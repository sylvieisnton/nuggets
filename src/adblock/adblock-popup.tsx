import { createSignal, flush } from 'solid-js';
import { render } from '@solidjs/web';
import {
	adblockCosmeticStyle,
	adblockModes,
	adblockSiteHost,
	getAdblockSiteStats,
	getAdblockStatus,
	isAdblockAllowlisted,
	mergeAdblockCustomFilters,
	readAdblockCustomFilters,
	setAdblockAllowlisted,
	subscribeAdblock,
	subscribeAdblockRequests,
	writeAdblockCustomFilters,
	writeAdblockMode,
	type AdblockMode,
} from './';
import { AdblockView, isWebUrl, modeIndex, readAdblockView } from './adblock-popup-view';
import { openFilterDialog } from './adblock-popup-dialog';
import { startElementPicker } from './adblock-picker';
import { buildAdblockReportUrl } from './adblock-report';
import { activeFindTarget, activeTabUrl, newTab, openInternal, reload } from '../browser/browser';
import { icon } from '../shared/icons';
import { revealPageSection } from '../pages/pages';
import {
	activeFrameDocument,
	createSitePopupController,
	type SitePopupContent,
} from '../shared/site-popup';
import { VERSION } from '../shared/version';
import './adblock-popup.scss';
import { notify, errorMessageOr } from '../shared/utils';

function applyCosmeticStyle(doc: Document | null | undefined, url: string): void {
	if (!doc) return;
	try {
		let style = doc.querySelector<HTMLStyleElement>('style[data-nuggets-adblock="true"]');
		if (!style) {
			style = doc.createElement('style');
			style.setAttribute('data-nuggets-adblock', 'true');
			const parent = doc.head ?? doc.documentElement;
			if (!parent) return;
			parent.append(style);
		}
		style.textContent = adblockCosmeticStyle(url);
	} catch {}
}

function applyActiveCosmeticStyle(): void {
	try {
		const target = activeFindTarget();
		if (target.kind !== 'frame' || !target.root || target.root.nodeType !== 9) return;
		applyCosmeticStyle(target.root as Document, activeTabUrl());
	} catch {}
}

function hasNetworkFilterLine(value: string): boolean {
	return value.split(/\r\n|\r|\n/).some((line) => {
		const trimmed = line.trim();
		return Boolean(trimmed) && !trimmed.includes('##') && !trimmed.includes('#@#');
	});
}

export function syncAdblockButton(button: HTMLElement): void {
	if (!button) return;
	const stats = getAdblockSiteStats(activeTabUrl());
	const active = stats.mode !== 'off' && !stats.allowlisted && Boolean(stats.host);
	button.innerHTML = icon(active ? 'shield' : 'shield-off');
	button.classList.toggle('adblock-inactive', !active);
	const label =
		stats.mode === 'off'
			? 'Adblock: off'
			: !stats.host
				? 'Adblock: no website'
				: stats.allowlisted
					? 'Adblock: off on this site'
					: 'Adblock: on';
	button.title = label;
	button.setAttribute('aria-label', label);
}

function toggleSiteBlocking(refresh: () => void): void {
	const url = activeTabUrl();
	const host = adblockSiteHost(url);
	if (!host) return;
	const next = !isAdblockAllowlisted(url);
	try {
		setAdblockAllowlisted(url, next);
	} catch (error) {
		notify(errorMessageOr(error, 'Could not update ad blocking for this site.'));
		return;
	}
	refresh();
	notify(next ? `Ad blocking disabled on ${host}` : `Ad blocking enabled on ${host}`);
	if (isWebUrl(activeTabUrl())) reload();
}

function saveCustomFilter(value: string, savedMessage: string, failureMessage: string): void {
	const existing = readAdblockCustomFilters();
	const merged = mergeAdblockCustomFilters(existing, value);
	if (merged === existing) {
		notify('Filter already exists');
		return;
	}
	try {
		writeAdblockCustomFilters(merged);
		notify(savedMessage);
	} catch (error) {
		notify(errorMessageOr(error, failureMessage));
	}
}

function pickElement(): void {
	closeAdblockPopup();
	const targetDoc = activeFrameDocument();
	if (!targetDoc) return;
	notify('Click an element to hide it, or press Esc to cancel.');
	startElementPicker(targetDoc, (selector) => {
		const currentUrl = activeTabUrl();
		const host = adblockSiteHost(currentUrl);
		const defaultFilter = host ? `${host}##${selector}` : `##${selector}`;
		openFilterDialog({
			title: 'Hide element',
			description: 'Edit the filter line if needed, then save it to hide this element.',
			value: defaultFilter,
			submitLabel: 'Save filter',
			onSave: (value) => {
				saveCustomFilter(
					value,
					hasNetworkFilterLine(value)
						? `Saved ${value}. Reload the page to apply network rules.`
						: `Saved ${value}`,
					'Could not save filter.',
				);
				applyCosmeticStyle(targetDoc, currentUrl);
			},
		});
	});
}

function createCustomFilter(): void {
	const host = adblockSiteHost(activeTabUrl());
	closeAdblockPopup();
	openFilterDialog({
		title: 'Create a custom filter',
		description: host
			? `Add one or more filter lines for ${host} or any site. Examples: ||ads.example.com^ and ##.ad-banner`
			: 'Add one or more filter lines. Examples: ||ads.example.com^ and ##.ad-banner',
		value: '',
		multiline: true,
		submitLabel: 'Save filter',
		onSave: (value) => {
			saveCustomFilter(
				value,
				'Custom filter saved. Reload the page to apply network rules.',
				'Could not save custom filter.',
			);
			applyActiveCosmeticStyle();
		},
	});
}

function reportIssue(): void {
	const url = activeTabUrl();
	const reportUrl = buildAdblockReportUrl(url, getAdblockStatus(), getAdblockSiteStats(url), {
		version: VERSION,
		userAgent: navigator.userAgent,
		platform: navigator.platform,
	});
	closeAdblockPopup();
	newTab(reportUrl);
}

function openAdblockSettings(): void {
	closeAdblockPopup();
	openInternal('settings');
	const host = document.querySelector<HTMLElement>('#internal .nuggets-page-host:not([hidden])');
	if (host) revealPageSection(host, 'settings', 'adblock');
}

function mountAdblockPopup(panel: HTMLElement, isDestroyed: () => boolean): SitePopupContent {
	let slider: HTMLInputElement | undefined;
	const initial = readAdblockView();
	const [view, setView] = createSignal(initial);
	const [mode, setMode] = createSignal<AdblockMode>(initial.stats.mode);

	const showMode = (next: AdblockMode) => {
		setMode(next);
		if (!slider) return;
		const value = String(modeIndex(next));
		if (slider.value !== value) slider.value = value;
	};
	const refresh = () => {
		if (isDestroyed()) return;
		const next = readAdblockView();
		setView(next);
		showMode(next.stats.mode);
	};
	const selectMode = (index: number) => {
		const selected = adblockModes[index];
		if (!selected) return;
		showMode(selected.id);
		flush();
		try {
			writeAdblockMode(selected.id);
		} catch (error) {
			notify(errorMessageOr(error, 'Could not save filtering mode.'));
			showMode(getAdblockStatus().mode);
		}
	};

	const dispose = render(
		() => (
			<AdblockView
				view={view()}
				mode={mode()}
				bindSlider={(element) => {
					slider = element;
				}}
				selectMode={selectMode}
				toggleBlocking={() => toggleSiteBlocking(refresh)}
				pickElement={pickElement}
				createCustomFilter={createCustomFilter}
				reportIssue={reportIssue}
				openSettings={openAdblockSettings}
			/>
		),
		panel,
	);
	showMode(initial.stats.mode);

	const subscribe = () => {
		const unsubscribeAdblock = subscribeAdblock(() => refresh());
		const unsubscribeRequests = subscribeAdblockRequests((host) => {
			if (host === adblockSiteHost(activeTabUrl())) refresh();
		});
		return () => {
			unsubscribeAdblock();
			unsubscribeRequests();
		};
	};

	return { refresh, subscribe, dispose };
}

const adblockPopup = createSitePopupController({
	id: 'adblock-popup',
	className: 'adblock-popup',
	label: 'Adblock',
	mount: mountAdblockPopup,
});

export function closeAdblockPopup(restoreFocus = false): void {
	adblockPopup.close(restoreFocus);
}

export function toggleAdblockPopup(anchor: HTMLElement): void {
	adblockPopup.toggle(anchor);
}
