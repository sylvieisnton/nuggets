import { watchCloakFrame } from '../../settings/cloak';
import { storage } from '../../shared/storage';
import { internalRoute, internalUrl, isInternalUrl, routes, type Route } from '../../pages/routes';
import { createProxyFrame, type NavigationKind } from '../../proxy';
import { watchFormInput } from '../../tabs/sleep';
import { failedLoadSession } from '../../tabs/session';
import { resolveAddress } from '../address';
import { isEditableTarget, isMacPlatform, shortcutFor } from '../keyboard';
import { currentPage, nextVisitTime, publish, publishFavicon } from './dom';
import { renderActive, renderIcon, updatePage } from './render';
import { focusSplitTab, selectTab } from './selection';
import { wakeTab } from './sleep';
import { isTabVisible } from './splits';
import {
	browserState,
	displayed,
	privateStartPage,
	startPage,
	type Session,
	type Tab,
} from './state';
import { newTab } from './tabs';
import { notify } from '../../shared/utils';

const shortcutForwardedWindows = new WeakSet<Window>();

function forwardFrameShortcuts(win: Window): void {
	if (shortcutForwardedWindows.has(win)) return;
	shortcutForwardedWindows.add(win);
	win.addEventListener(
		'keydown',
		(event) => {
			if (
				!event.isTrusted ||
				event.isComposing ||
				event.key === 'Process' ||
				(event.altKey && isMacPlatform() && isEditableTarget(event.target)) ||
				!shortcutFor(event)
			)
				return;
			const forwarded = new KeyboardEvent('keydown', {
				key: event.key,
				code: event.code,
				ctrlKey: event.ctrlKey,
				metaKey: event.metaKey,
				altKey: event.altKey,
				shiftKey: event.shiftKey,
				repeat: event.repeat,
				bubbles: true,
				cancelable: true,
			});
			document.dispatchEvent(forwarded);
			if (forwarded.defaultPrevented) {
				event.preventDefault();
				event.stopPropagation();
			}
		},
		true,
	);
}

function abandonPending(tab: Tab, session: Session, failedUrl: string | undefined) {
	const before = displayed(tab);
	const wasRestoring = Boolean(session.restoring);
	if (session.origin && internalRoute(session.origin.url)) tab.local = session.origin;
	session.origin = undefined;
	session.diverged = true;
	session.pending = undefined;
	session.restoring = false;
	const restoreUrl =
		!wasRestoring &&
		session.frame &&
		!tab.local &&
		session.page.url &&
		session.page.url !== failedUrl
			? session.page.url
			: undefined;
	if (restoreUrl) session.restoring = true;
	updatePage(tab, before);
	return restoreUrl;
}

async function loadFrame(tab: Tab, session: Session) {
	session.loading = true;
	const isCurrent = () => browserState.tabs.includes(tab) && tab.session === session;
	try {
		const frame = await createProxyFrame({
			onNewTab: (url) => newTab(url, { private: tab.private }),
			isPrivate: () => tab.private,
			onFrame: (win) => {
				tab.audio.attach(win);
				forwardFrameShortcuts(win);
				watchFormInput(win, (document) => tab.dirtyDocuments.add(document));
				watchCloakFrame(win);
				const focus = () => focusSplitTab(tab);
				win.addEventListener('pointerdown', focus, true);
				win.addEventListener('focusin', focus, true);
			},
		});
		if (!isCurrent()) return frame.dispose();
		session.frame = frame;
		frame.element.hidden = !isTabVisible(tab);
		frame.onIcon((src, settled) => {
			if (!isCurrent()) return;
			session.favicon = src;
			session.faviconData = undefined;
			renderIcon(tab);
			if (!src && settled && !tab.private) {
				queueMicrotask(() => {
					if (!isCurrent() || session.pending || !session.page.url) return;
					if (session.favicon === undefined && session.faviconData === undefined)
						publishFavicon(session.page.url, undefined, session.visitTime);
				});
			}
		});
		frame.onError((message) => {
			if (!isCurrent()) return;
			const failedUrl = session.pending;
			session.silent = false;
			const restoreUrl = abandonPending(tab, session, failedUrl);
			if (
				failedUrl &&
				!session.page.url &&
				tab === browserState.active &&
				!tab.local &&
				browserState.ui
			) {
				browserState.ui.address.value = failedUrl;
				browserState.ui.address.select();
			}
			if (restoreUrl) session.frame!.navigate(restoreUrl);
			notify(message);
		});
		frame.onChange((url, title, kind: NavigationKind = 'navigate') => {
			if (!isCurrent()) return;
			const silent = Boolean(session.silent);
			const traversing = Boolean(session.traversing);
			const pending = session.pending;
			const origin = session.origin;
			session.silent = false;
			session.restoring = false;
			session.traversing = false;
			const isStart = !url || url === 'about:blank';
			if (isStart && pending) return;
			const before = displayed(tab);
			const current = session.page.url;
			const changed = url !== current;
			const historyNavigation = !pending && (kind === 'replace' || kind === 'traverse');
			let visit =
				!isStart && !silent && !traversing && !historyNavigation && (!!pending || changed);
			if (changed && !isStart) {
				if (kind === 'traverse' && !pending) {
					if (!tab.trail.traverse(current, url) && !silent && !traversing) {
						tab.trail.push(current, url);
						visit = true;
					}
				} else if (kind === 'replace' && !pending) {
				} else if (visit) {
					if (tab.local) session.diverged = true;
					else if (origin) tab.trail.push(origin.url, url);
					else if (!pending) tab.trail.push(before.url, url);
				}
			}
			session.origin = undefined;
			session.pending = undefined;
			session.page = isStart
				? tab.private
					? privateStartPage
					: startPage
				: { url, title: title || (session.page.url === url ? session.page.title : url) };
			if (visit) session.visitTime = nextVisitTime();
			updatePage(tab, before);
			if (visit && !tab.private)
				publish('visit', {
					...session.page,
					favicon: session.faviconData,
					time: session.visitTime,
				});
		});
		browserState.ui?.frames.append(frame.element);
		if (isTabVisible(tab)) renderActive(false);
		if (session.pending) frame.navigate(session.pending);
	} catch (error) {
		if (!isCurrent()) return;
		const before = displayed(tab);
		if (session.origin && internalRoute(session.origin.url)) tab.local = session.origin;
		const fallback = failedLoadSession(session, tab.private ? privateStartPage : startPage);
		tab.session = fallback.session;
		tab.sleeping = fallback.sleeping;
		session.frame?.dispose();
		updatePage(tab, before);
		notify(
			`Could not initialize the browser tab${error instanceof Error ? `: ${error.message}` : '.'}`,
		);
	} finally {
		session.loading = false;
	}
}

export function navigateTab(tab: Tab, url: string, restoring = false, traversing = false) {
	const before = displayed(tab);
	const session = tab.session;
	const route = internalRoute(url);
	tab.sleeping = false;
	if (route || !url || isInternalUrl(url)) {
		if (!restoring) tab.trail.push(session.origin?.url ?? before.url, url);
		session.origin = undefined;
		session.traversing = false;
		tab.local = !url
			? tab.private
				? privateStartPage
				: startPage
			: route
				? { url, title: routes[route].title }
				: { url, title: 'Invalid URL' };
		updatePage(tab, before);
		return;
	}
	tab.local = undefined;
	if (session.frame && !session.pending && session.page.url === url) {
		if (!restoring) tab.trail.push(before.url, url);
		updatePage(tab, before);
		if (!restoring) session.frame.reload();
		return;
	}
	if (!restoring) session.origin ??= before;
	session.restoring = false;
	session.traversing = traversing;
	session.pending = url;
	updatePage(tab, before);
	if (tab.session !== session || session.pending !== url || !browserState.tabs.includes(tab))
		return;
	if (session.frame) session.frame.navigate(url);
	else if (!session.loading) void loadFrame(tab, session);
}

export function navigate(value: string) {
	const input = value.trim();
	const { active, ui } = browserState;
	if (!active || !input) return;
	const url = resolveAddress(input, storage.engine);
	if (ui) ui.address.value = url;
	navigateTab(active, url);
}

function sameUrl(a: string, b: string) {
	try {
		return new URL(a).href === new URL(b).href;
	} catch {
		return a === b;
	}
}

export function settleDownload(url: string) {
	for (const tab of browserState.tabs) {
		const session = tab.session;
		const pending = session.pending;
		if (!pending || !sameUrl(pending, url)) continue;
		const restoreUrl = abandonPending(tab, session, pending);
		if (restoreUrl) session.frame!.navigate(restoreUrl);
	}
}

export function reloadTab(tab: Tab) {
	if (!displayed(tab).url) return;
	if (tab.sleeping) {
		wakeTab(tab);
		return;
	}
	if (tab.local) {
		if (tab === browserState.active) publish('pagechange', { ...tab.local, reload: true });
		return;
	}
	tab.session.frame?.reload();
}

export function reload() {
	if (browserState.active) reloadTab(browserState.active);
}

export function step(direction: 'back' | 'forward') {
	const tab = browserState.active;
	if (!tab) return;
	const current = displayed(tab).url;
	const target = tab.trail.step(current, direction);
	if (target === undefined) return;
	if (
		tab.session.frame &&
		tab.session.page.url &&
		target &&
		!internalRoute(target) &&
		!isInternalUrl(target) &&
		target !== tab.session.page.url
	) {
		const before = displayed(tab);
		tab.local = undefined;
		tab.session.restoring = false;
		tab.session.traversing = true;
		tab.session.pending = target;
		updatePage(tab, before);
		if (tab.session.frame.traverse(target, direction)) return;
	}
	navigateTab(tab, target, true, true);
}

export function openInternal(route: Route, options: { private?: boolean } = {}) {
	const url = internalUrl(route);
	const isPrivate = options.private ?? browserState.active?.private === true;
	const existing = browserState.tabs.find(
		(tab) => tab.private === isPrivate && displayed(tab).url === url,
	);
	if (existing) selectTab(existing, true);
	else if (browserState.active && browserState.active.private === isPrivate && !currentPage().url)
		navigate(url);
	else newTab(url, { private: isPrivate });
}

export function goHome() {
	const { active, ui } = browserState;
	if (!active || !ui) return;
	navigateTab(active, '');
	ui.address.value = '';
	ui.query.focus();
}

export function reloadAllTabs(): void {
	for (const tab of browserState.tabs) if (!tab.sleeping) reloadTab(tab);
}
