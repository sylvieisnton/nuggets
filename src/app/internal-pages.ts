import {
	currentPage,
	focusTabElement,
	isSplitViewActive,
	navigate,
	newTab,
	visibleTabs,
} from '../browser/browser';
import { forwardFrameShortcuts } from '../browser/frame-shortcuts';
import {
	playPendingGameLaunch,
	readGamesViewState,
	restoreGamesViewState,
} from '../games/games-page';
import type { GamesViewState } from '../games/ui';
import { clearPage, renderInvalidPage, renderPage, syncPageSidebar } from '../pages/pages';
import { internalRoute, isInternalUrl, type Route } from '../pages/routes';
import { dismissContextMenu } from '../shared/context-menu';
import { $ } from './dom';

type ViewState = { query: string; scroll: number } | { games: GamesViewState };
type InternalHost = {
	element: HTMLElement;
	route?: Route | 'invalid';
	results?: HTMLElement;
};

type InternalPages = {
	activeInternalHost: () => HTMLElement | undefined;
	activePageResults: () => HTMLElement | undefined;
	pruneInternalHosts: () => void;
	refreshPage: (force?: boolean, focusOnly?: boolean) => void;
	syncSplitVisibility: () => void;
	bindFocus: () => void;
};

export function createInternalPages(options: { synchronize: () => void }): InternalPages {
	const { synchronize } = options;
	const views = new WeakMap<Element, Map<Route, ViewState>>();
	const internalHosts = new Map<Element, InternalHost>();
	let rememberView: (() => void) | undefined;

	function activeInternalHost(): HTMLElement | undefined {
		const tab = document.querySelector('.tab.active');
		return tab ? internalHosts.get(tab)?.element : undefined;
	}
	function activePageResults(): HTMLElement | undefined {
		const tab = document.querySelector('.tab.active');
		return tab ? internalHosts.get(tab)?.results : undefined;
	}
	function internalHost(tab: Element): InternalHost {
		const existing = internalHosts.get(tab);
		if (existing) return existing;
		const element = document.createElement('div');
		element.className = 'nuggets-page-host';
		const tabId = tab instanceof HTMLElement ? tab.dataset.tabId : undefined;
		if (tabId) element.dataset.tabId = tabId;
		$('internal').append(element);
		const host: InternalHost = { element };
		internalHosts.set(tab, host);
		return host;
	}
	function pruneInternalHosts() {
		for (const [tab, host] of internalHosts) {
			if (tab.isConnected) continue;
			clearPage(host.element);
			host.element.remove();
			internalHosts.delete(tab);
		}
	}
	function tabElementIsPrivate(tabElement: Element | null): boolean {
		return tabElement instanceof HTMLElement && tabElement.dataset.private === 'true';
	}
	function watchFrameFocus(tabElement: Element, win: Window): void {
		const focus = () => focusTabElement(tabElement);
		win.addEventListener('pointerdown', focus, true);
		win.addEventListener('focusin', focus, true);
	}
	function viewStates(tabElement: Element): Map<Route, ViewState> {
		const state = views.get(tabElement) ?? new Map<Route, ViewState>();
		views.set(tabElement, state);
		return state;
	}
	function renderInvalid(host: InternalHost, url: string, isPrivate: boolean): void {
		host.route = 'invalid';
		host.results = renderInvalidPage(host.element, url, {
			open: navigate,
			newTab: (value) => newTab(value, { private: isPrivate }),
			changed: synchronize,
		});
	}
	function renderRoute(
		tabElement: Element,
		host: InternalHost,
		route: Route,
		isPrivate: boolean,
	): HTMLElement {
		const previous = viewStates(tabElement).get(route);
		const results = renderPage(host.element, route, {
			open: navigate,
			newTab: (value) => newTab(value, { private: isPrivate }),
			changed: synchronize,
			isPrivate: () => isPrivate,
			onFrame: (win) => {
				watchFrameFocus(tabElement, win);
				forwardFrameShortcuts(win);
			},
		});
		host.route = route;
		host.results = results;
		if (!previous) return results;
		if ('games' in previous) {
			restoreGamesViewState(results, previous.games);
			return results;
		}
		const search = host.element.querySelector<HTMLInputElement>('input[type=search]');
		const viewport = host.element.querySelector<HTMLElement>('.nuggets-page-content');
		if (search && viewport) {
			search.value = previous.query;
			search.dispatchEvent(new Event('input'));
			viewport.scrollTop = previous.scroll;
		}
		return results;
	}
	function viewRecorder(
		tabElement: Element,
		container: HTMLElement,
		route: Route,
		results: HTMLElement,
	): () => void {
		const state = viewStates(tabElement);
		if (route === 'games') {
			return () => {
				const games = readGamesViewState(results);
				if (games) state.set(route, { games });
			};
		}
		const search = container.querySelector<HTMLInputElement>('input[type=search]');
		const viewport = container.querySelector<HTMLElement>('.nuggets-page-content');
		return () =>
			state.set(route, { query: search?.value ?? '', scroll: viewport?.scrollTop ?? 0 });
	}
	function ensureInternalPage(tabElement: Element, url: string, isPrivate: boolean): void {
		const route = internalRoute(url);
		const host = internalHost(tabElement);
		if (!route) {
			if (isInternalUrl(url)) {
				if (host.route === 'invalid' && host.results) return;
				renderInvalid(host, url, isPrivate);
				return;
			}
			if (host.route === undefined) return;
			clearPage(host.element);
			host.route = undefined;
			host.results = undefined;
			return;
		}
		if (host.route === route && host.results) {
			syncPageSidebar(host.element);
			if (route === 'games') playPendingGameLaunch(host.results);
			return;
		}
		renderRoute(tabElement, host, route, isPrivate);
	}

	function updateHostVisibility(visible: ReturnType<typeof visibleTabs>): void {
		for (const [tabElement, host] of internalHosts) {
			const entry = visible.find((item) => item.button === tabElement);
			host.element.hidden = !(entry && isInternalUrl(entry.url));
			if (entry && isSplitViewActive()) host.element.dataset.splitPane = String(entry.pane);
			else delete host.element.dataset.splitPane;
		}
	}
	function ensureVisiblePages(
		visible: ReturnType<typeof visibleTabs>,
		skip: (entry: ReturnType<typeof visibleTabs>[number]) => boolean,
	): void {
		for (const entry of visible) {
			if (skip(entry)) continue;
			if (isInternalUrl(entry.url))
				ensureInternalPage(entry.button, entry.url, entry.private);
		}
	}

	function syncSplitVisibility(): void {
		pruneInternalHosts();
		const visible = visibleTabs();
		updateHostVisibility(visible);
		ensureVisiblePages(visible, (entry) => entry.active);
	}

	function refreshPage(force = false, focusOnly = false) {
		dismissContextMenu();
		rememberView?.();
		rememberView = undefined;
		pruneInternalHosts();
		const url = currentPage().url;
		const route = internalRoute(url);
		const tab = document.querySelector('.tab.active');
		if (!tab) return;
		const isPrivate = tabElementIsPrivate(tab);
		const host = internalHost(tab);
		const visible = visibleTabs();
		updateHostVisibility(visible);
		ensureVisiblePages(visible, (entry) => entry.button === tab);
		const container = host.element;
		if (!route) {
			if (isInternalUrl(url)) {
				renderInvalid(host, url, isPrivate);
				return;
			}
			clearPage(container);
			host.route = undefined;
			host.results = undefined;
			return;
		}
		if (!force && host.route === route && host.results) {
			if (route === 'games') {
				syncPageSidebar(container);
				playPendingGameLaunch(host.results);
				rememberView = viewRecorder(tab, container, route, host.results);
				return;
			}
			if (focusOnly) {
				syncPageSidebar(container);
				rememberView = viewRecorder(tab, container, route, host.results);
				return;
			}
		}
		const results = renderRoute(tab, host, route, isPrivate);
		rememberView = viewRecorder(tab, container, route, results);
	}

	function focusInternalHost(event: Event) {
		if (!(event.target instanceof Node)) return;
		for (const [tabElement, host] of internalHosts) {
			if (host.element.contains(event.target)) {
				focusTabElement(tabElement);
				return;
			}
		}
	}

	function bindFocus() {
		const internalRoot = $('internal');
		internalRoot.addEventListener('pointerdown', focusInternalHost, true);
		internalRoot.addEventListener('focusin', focusInternalHost, true);
		window.addEventListener('splitchange', syncSplitVisibility);
	}

	return {
		activeInternalHost,
		activePageResults,
		pruneInternalHosts,
		refreshPage,
		syncSplitVisibility,
		bindFocus,
	};
}
