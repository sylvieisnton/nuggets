import { browserState, displayed, type Tab } from './state';

export type ActiveFindTarget = {
	kind: 'start' | 'internal' | 'frame';
	root: Document | HTMLElement | null;
};

export function internalHostFor(tab: Tab): HTMLElement | null {
	const id = tab.button.dataset.tabId;
	if (!id) return null;
	return document.querySelector<HTMLElement>(`#internal .nuggets-page-host[data-tab-id="${id}"]`);
}

export function activeFindTarget(): ActiveFindTarget {
	const tab = browserState.active;
	if (!tab || !displayed(tab).url) {
		return { kind: 'start', root: document.getElementById('start') };
	}
	if (tab.local) {
		const host = internalHostFor(tab);
		const content = host?.querySelector<HTMLElement>('.nuggets-page-content');
		return { kind: 'internal', root: content ?? host ?? null };
	}
	const frame = tab.session.frame?.element;
	if (!frame) return { kind: 'frame', root: null };
	try {
		return { kind: 'frame', root: frame.contentDocument ?? null };
	} catch {
		return { kind: 'frame', root: null };
	}
}

export function activeFindRoot(): Document | HTMLElement | null {
	return activeFindTarget().root;
}
