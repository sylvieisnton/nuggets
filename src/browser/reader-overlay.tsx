import { createSignal, flush } from 'solid-js';
import { render } from '@solidjs/web';
import { activeFindTarget, activeTabUrl, isSplitViewActive, navigate, newTab } from './browser';
import { registerPaletteAction } from './palette';
import {
	clampReaderFontSize,
	extractReaderArticle,
	looksLikeArticle,
	readerDefaultSettings,
	readerWidths,
	readReaderSettings,
	renderReaderContent,
	writeReaderSettings,
	type ReaderArticle,
	type ReaderSettings,
} from './reader';
import { activeTabIsPrivate } from '../tabs/private';
import { resolveReaderImages, resolveReaderLinks } from './reader-overlay-resources';
import { ReaderView, type ReaderHeading } from './reader-overlay-view';
import './reader.scss';
import { notify, isHttpUrl } from '../shared/utils';

const overlayId = 'reader-overlay';

let overlay: HTMLElement | undefined;
let toolbarButton: HTMLButtonElement | undefined;
let frames: HTMLElement | undefined;
let scroller: HTMLElement | undefined;
let contentElement: HTMLElement | undefined;

const emptyHeading: ReaderHeading = { title: '', source: '', sourceHidden: false };
const [settings, setSettings] = createSignal<ReaderSettings>({ ...readerDefaultSettings });
const [heading, setHeading] = createSignal<ReaderHeading>(emptyHeading);

let open = false;
let initialized = false;
let openRequestId = 0;
let returnFocus: HTMLElement | null = null;
const loadingDocuments = new WeakSet<Document>();

function activeReaderDocument(): Document | undefined {
	try {
		const target = activeFindTarget();
		if (target.kind !== 'frame' || !target.root || target.root.nodeType !== 9) return undefined;
		return target.root as Document;
	} catch {
		return undefined;
	}
}

export function readerModeOpen(): boolean {
	return open;
}

export function readerModeAvailable(): boolean {
	if (open) return true;
	try {
		const url = activeTabUrl();
		if (!isHttpUrl(url)) return false;
		const doc = activeReaderDocument();
		return Boolean(doc && looksLikeArticle(doc));
	} catch {
		return false;
	}
}

function buildOverlay(): void {
	if (overlay) return;
	const host = document.querySelector('main') ?? document.body;
	overlay = document.createElement('div');
	overlay.className = 'reader-overlay';
	overlay.id = overlayId;
	overlay.hidden = true;
	overlay.tabIndex = -1;
	overlay.setAttribute('role', 'region');
	overlay.setAttribute('aria-label', 'Reader mode');
	setSettings(readReaderSettings());
	render(
		() => (
			<ReaderView
				settings={settings}
				heading={heading}
				onUpdate={updateSettings}
				onClose={() => closeReaderMode({ restoreFocus: true })}
				scrollerRef={(element) => {
					scroller = element;
				}}
				contentRef={(element) => {
					contentElement = element;
				}}
			/>
		),
		overlay,
	);
	host.append(overlay);
	applySettingsToOverlay();
}

function applySettingsToOverlay(): void {
	if (!overlay) return;
	const current = settings();
	overlay.dataset.readerTheme = current.theme;
	overlay.style.setProperty('--reader-font-size', `${current.fontSize}px`);
	overlay.style.setProperty('--reader-width', readerWidths[current.width]);
}

function updateSettings(patch: Partial<ReaderSettings>): void {
	const next = { ...settings(), ...patch };
	next.fontSize = clampReaderFontSize(next.fontSize);
	writeReaderSettings(next);
	setSettings(next);
	flush();
	applySettingsToOverlay();
}

function renderArticle(
	extracted: ReaderArticle,
	linkHrefs: ReadonlyMap<string, string> = new Map(),
): void {
	if (!overlay || !contentElement) return;
	setHeading({
		title: extracted.title,
		source: extracted.site || extracted.url,
		sourceHidden: !extracted.site && !extracted.url,
	});
	contentElement.replaceChildren(
		renderReaderContent(document, extracted.nodes, {
			appOrigin: window.location.origin,
			resolveLinkHref: (url) => linkHrefs.get(url),
			onLinkClick: (url) => {
				closeReaderMode();
				navigate(url);
			},
			onLinkNewTab: (url) => {
				closeReaderMode();
				newTab(url, { private: activeTabIsPrivate() });
			},
		}),
	);
	if (scroller) scroller.scrollTop = 0;
}

function syncReaderButton(): void {
	if (!toolbarButton) return;
	const available = readerModeAvailable();
	toolbarButton.hidden = !available;
	toolbarButton.classList.toggle('active', open);
	toolbarButton.setAttribute('aria-pressed', String(open));
	const label = open ? 'Exit reader mode' : 'Reader mode';
	toolbarButton.title = label;
	toolbarButton.setAttribute('aria-label', label);
}

function watchLoadingDocument(doc: Document | undefined): void {
	if (!doc || doc.readyState !== 'loading' || loadingDocuments.has(doc)) return;
	loadingDocuments.add(doc);
	try {
		doc.addEventListener(
			'DOMContentLoaded',
			() => {
				loadingDocuments.delete(doc);
				syncReaderButton();
			},
			{ once: true },
		);
	} catch {}
}

function refreshReaderAvailability(): void {
	syncReaderButton();
	try {
		watchLoadingDocument(activeReaderDocument());
	} catch {}
}

function setFramesInert(inert: boolean): void {
	if (!frames) return;
	if (inert && isSplitViewActive()) return;
	if (inert) {
		frames.setAttribute('inert', '');
		frames.setAttribute('aria-hidden', 'true');
	} else {
		frames.removeAttribute('inert');
		frames.removeAttribute('aria-hidden');
	}
}

async function openReaderMode(): Promise<boolean> {
	if (open) return true;
	if (!overlay) buildOverlay();
	if (!overlay) return false;
	const url = activeTabUrl();
	if (!isHttpUrl(url)) {
		notify('Reader mode is only available on web pages.');
		return false;
	}
	const doc = activeReaderDocument();
	if (!doc) {
		notify('Reader mode is not available on this page.');
		return false;
	}
	const extracted = extractReaderArticle(doc, {
		pageUrl: url,
		appOrigin: window.location.origin,
	});
	if (!extracted) {
		notify('No article found on this page.');
		return false;
	}
	const requestId = ++openRequestId;
	const appOrigin = window.location.origin;
	const [nodes, linkHrefs] = await Promise.all([
		resolveReaderImages(extracted.nodes, appOrigin),
		resolveReaderLinks(extracted.nodes, appOrigin),
	]);
	if (requestId !== openRequestId || activeTabUrl() !== url) return false;
	returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	open = true;
	setSettings(readReaderSettings());
	renderArticle({ ...extracted, nodes }, linkHrefs);
	flush();
	applySettingsToOverlay();
	overlay.hidden = false;
	setFramesInert(true);
	syncReaderButton();
	overlay.focus({ preventScroll: true });
	return true;
}

function closeReaderMode({ restoreFocus = false }: { restoreFocus?: boolean } = {}): void {
	if (!open) return;
	open = false;
	if (overlay) overlay.hidden = true;
	setHeading((current) => ({ ...emptyHeading, sourceHidden: current.sourceHidden }));
	contentElement?.replaceChildren();
	setFramesInert(false);
	syncReaderButton();
	const focusTarget = returnFocus ?? toolbarButton;
	returnFocus = null;
	if (restoreFocus && focusTarget?.isConnected) focusTarget.focus({ preventScroll: true });
}

export function toggleReaderMode(): void {
	if (open) closeReaderMode({ restoreFocus: true });
	else void openReaderMode();
}

export function readerFrameLoadTargetsActiveDocument(
	frameDocument: Document | null | undefined,
	activeDocument: Document | undefined,
): boolean {
	return Boolean(activeDocument && frameDocument === activeDocument);
}

export function initReaderMode(): void {
	if (initialized) return;
	initialized = true;
	toolbarButton = document.querySelector<HTMLButtonElement>('#reader-mode') ?? undefined;
	frames = document.querySelector<HTMLElement>('#frames') ?? undefined;
	if (toolbarButton) {
		toolbarButton.addEventListener('click', () => toggleReaderMode());
	}
	registerPaletteAction({
		id: 'reader-mode',
		title: 'Reader mode',
		keywords: ['article', 'reading', 'distraction free', 'extract'],
		icon: 'book-open',
		available: () => readerModeAvailable(),
		run: () => toggleReaderMode(),
	});
	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape' || !open || event.defaultPrevented) return;
		if (document.querySelector('dialog:modal')) return;
		event.preventDefault();
		event.stopPropagation();
		closeReaderMode({ restoreFocus: true });
	});
	window.addEventListener('pagechange', () => {
		openRequestId += 1;
		if (open) closeReaderMode();
		refreshReaderAvailability();
	});
	window.addEventListener('pagetitle', refreshReaderAvailability);
	frames?.addEventListener(
		'load',
		(event) => {
			if (!(event.target instanceof HTMLIFrameElement)) return;
			let frameDocument: Document | null = null;
			try {
				frameDocument = event.target.contentDocument;
			} catch {
				return;
			}
			if (!readerFrameLoadTargetsActiveDocument(frameDocument, activeReaderDocument()))
				return;
			openRequestId += 1;
			if (open) closeReaderMode();
			refreshReaderAvailability();
		},
		true,
	);
	refreshReaderAvailability();
}
