import { browserState, displayed, startPage, type BrowserElements, type Page } from './state';

export function collectUI(): BrowserElements {
	return {
		tabs: document.querySelector<HTMLElement>('#tabs'),
		newTab: document.querySelector<HTMLButtonElement>('#new-tab'),
		back: document.querySelector<HTMLButtonElement>('#back'),
		forward: document.querySelector<HTMLButtonElement>('#forward'),
		reload: document.querySelector<HTMLButtonElement>('#reload'),
		home: document.querySelector<HTMLButtonElement>('#home'),
		address: document.querySelector<HTMLInputElement>('#address'),
		navigation: document.querySelector<HTMLFormElement>('#navigation'),
		start: document.querySelector<HTMLElement>('#start'),
		query: document.querySelector<HTMLInputElement>('#query'),
		search: document.querySelector<HTMLFormElement>('#search'),
		frames: document.querySelector<HTMLElement>('#frames'),
		internal: document.querySelector<HTMLElement>('#internal'),
	};
}

let lastVisitTime = 0;
export function nextVisitTime() {
	lastVisitTime = Math.max(Date.now(), lastVisitTime + 1);
	return lastVisitTime;
}

export function publish(
	name: 'pagechange' | 'pagetitle' | 'visit',
	page: Page & { favicon?: string; time?: number; reload?: boolean; focus?: boolean },
) {
	window.dispatchEvent(new CustomEvent(name, { detail: { ...page } }));
}

export function publishFavicon(url: string, favicon: string | undefined, visitTime?: number) {
	window.dispatchEvent(new CustomEvent('favicon', { detail: { url, favicon, visitTime } }));
}

export function currentPage(): Page {
	return { ...(browserState.active ? displayed(browserState.active) : startPage) };
}

export function activeMainElement(): HTMLElement | undefined {
	return browserState.ui?.frames.parentElement ?? undefined;
}
