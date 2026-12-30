import { readTabDisguiseSettings, resolveTabDisguise } from './model';
import { watchCloakFrame } from './tab-frames';

let nativeTitle: PropertyDescriptor | undefined;
let realTitle = '';
let appliedTitle: string | undefined;
let titleObserver: MutationObserver | undefined;
let originalFaviconHref: string | null | undefined;
let originalFaviconType: string | null = null;
let createdFaviconLink = false;
let awayState = false;
let cloakListenersInstalled = false;

function installTitleInterceptor(): void {
	if (typeof document === 'undefined' || nativeTitle) return;
	const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
	const get = descriptor?.get;
	const set = descriptor?.set;
	if (!descriptor || !get || !set) return;
	nativeTitle = descriptor;
	realTitle = String(get.call(document));
	Object.defineProperty(document, 'title', {
		configurable: true,
		enumerable: descriptor.enumerable ?? true,
		get() {
			return appliedTitle ?? String(get.call(document));
		},
		set(value: unknown) {
			realTitle = String(value);
			if (appliedTitle === undefined) set.call(document, realTitle);
		},
	});
}

function observeTitle(): void {
	if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
	if (titleObserver) return;
	const head = document.head ?? document.documentElement;
	if (!head) return;
	titleObserver = new MutationObserver(() => {
		if (appliedTitle === undefined || !nativeTitle?.get || !nativeTitle.set) return;
		if (nativeTitle.get.call(document) !== appliedTitle) {
			nativeTitle.set.call(document, appliedTitle);
		}
	});
	titleObserver.observe(head, { subtree: true, childList: true, characterData: true });
}

function applyTitle(title: string | undefined): void {
	if (!nativeTitle?.get || !nativeTitle.set) return;
	if (title !== undefined) {
		appliedTitle = title;
		if (nativeTitle.get.call(document) !== title) nativeTitle.set.call(document, title);
		return;
	}
	if (appliedTitle === undefined) return;
	appliedTitle = undefined;
	nativeTitle.set.call(document, realTitle);
}

function faviconType(href: string): string {
	if (!href.startsWith('data:')) return 'image/png';
	const mime = href.slice('data:'.length).split(/[;,]/)[0].trim();
	return mime.toLowerCase().startsWith('image/') ? mime : 'image/png';
}

function applyFavicon(href: string | undefined): void {
	if (typeof document === 'undefined' || !document.head) return;
	let link = document.head.querySelector<HTMLLinkElement>('link[rel~="icon"]');
	if (originalFaviconHref === undefined) {
		originalFaviconHref = link?.getAttribute('href') ?? null;
		originalFaviconType = link?.getAttribute('type') ?? null;
	}
	if (href === undefined) {
		if (!link) return;
		if (originalFaviconHref !== null) {
			if (link.getAttribute('href') !== originalFaviconHref) {
				link.setAttribute('href', originalFaviconHref);
			}
			if (originalFaviconType !== null) link.setAttribute('type', originalFaviconType);
			else link.removeAttribute('type');
		} else if (createdFaviconLink) {
			link.remove();
			createdFaviconLink = false;
		}
		return;
	}
	if (!link) {
		link = document.createElement('link');
		link.rel = 'icon';
		document.head.append(link);
		createdFaviconLink = true;
	}
	if (link.getAttribute('href') !== href) link.setAttribute('href', href);
	const type = faviconType(href);
	if (link.getAttribute('type') !== type) link.setAttribute('type', type);
}

function documentHasFocus(): boolean {
	try {
		return typeof document.hasFocus === 'function' ? document.hasFocus() : true;
	} catch {
		return true;
	}
}

function documentIsAway(): boolean {
	if (typeof document === 'undefined') return false;
	try {
		if (document.visibilityState === 'hidden') return true;
	} catch {}
	return !documentHasFocus();
}

export function applyCloak(): void {
	if (typeof document === 'undefined') return;
	installTitleInterceptor();
	observeTitle();
	const settings = readTabDisguiseSettings();
	const active = settings.enabled && (!settings.awayOnly || awayState);
	if (!active) {
		applyTitle(undefined);
		applyFavicon(undefined);
		return;
	}
	const disguise = resolveTabDisguise(settings);
	applyTitle(disguise.title);
	applyFavicon(disguise.src);
}

export function isCloakAway(): boolean {
	return awayState;
}

function updateAwayState(): void {
	const next = documentIsAway();
	if (next === awayState) {
		applyCloak();
		return;
	}
	awayState = next;
	applyCloak();
}

export function initCloak(): void {
	if (typeof document === 'undefined' || typeof window === 'undefined') return;
	if (cloakListenersInstalled) {
		applyCloak();
		return;
	}
	cloakListenersInstalled = true;
	awayState = documentIsAway();
	window.addEventListener('blur', () => window.setTimeout(updateAwayState, 0));
	window.addEventListener('focus', updateAwayState);
	document.addEventListener('visibilitychange', updateAwayState);
	watchCloakFrame(window);
	if (window.top !== window) watchCloakFrame(window.top);
	applyCloak();
}
