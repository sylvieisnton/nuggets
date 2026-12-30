import { applySitePreferences, siteHost } from '../../settings/site-settings';
import { icon } from '../../shared/icons';
import { captureIcon, iconIsDark, siteIcon } from '../../shared/site-icons';
import { internalRoute, isInternalUrl, routes } from '../../pages/routes';
import { setActiveTabPrivate } from '../../tabs/private';
import { refreshBrowserView } from '../browser-view';
import { publish } from './dom';
import { saveSession } from './session';
import { currentPair, isTabVisible, paneOf } from './splits';
import { syncSplitLayout } from './split-layout';
import { browserState, displayed, type Page, type Tab } from './state';
import { applyActiveZoom } from './zoom';

function applyFallbackIcon(tab: Tab, url: string) {
	const { session } = tab;
	void siteIcon(url, { private: tab.private }).then((source) => {
		if (!source || tab.session !== session || session.favicon || displayed(tab).url !== url)
			return;
		session.favicon = source;
		renderIcon(tab);
	});
}

export function renderIcon(tab: Tab) {
	const { favicon, pending } = tab.session;
	const { url } = displayed(tab);
	const route = internalRoute(url);
	if (route) {
		tab.icon.innerHTML = icon(routes[route].icon);
		return;
	}
	if (isInternalUrl(url)) {
		tab.icon.innerHTML = icon('info');
		return;
	}
	const navigatingElsewhere = Boolean(pending && pending !== tab.session.page.url);
	if (!favicon || !url || navigatingElsewhere) {
		tab.icon.innerHTML = icon(url ? 'globe' : 'nuggets');
		if (url && !navigatingElsewhere) applyFallbackIcon(tab, url);
		return;
	}
	const existing = tab.icon.querySelector<HTMLImageElement>('img');
	if (existing?.getAttribute('src') === favicon) {
		if (!tab.private) {
			existing.dataset.url = url;
			existing.dataset.visit = String(tab.session.visitTime ?? '');
		} else {
			delete existing.dataset.url;
			delete existing.dataset.visit;
		}
		if (existing.complete && existing.naturalWidth)
			tab.session.faviconData ??= captureIcon(existing);
		return;
	}
	const image = new Image(16, 16);
	image.alt = '';
	image.draggable = false;
	image.referrerPolicy = 'no-referrer';
	if (!tab.private) {
		image.dataset.url = url;
		image.dataset.visit = String(tab.session.visitTime ?? '');
	}
	image.onerror = () => {
		if (image.parentElement !== tab.icon) return;
		tab.session.favicon = undefined;
		renderIcon(tab);
	};
	image.onload = () => {
		if (image.parentElement !== tab.icon) return;
		tab.session.faviconData = captureIcon(image);
		void iconIsDark(image).then((dark) => {
			if (image.parentElement === tab.icon) image.classList.toggle('dark-icon', dark);
		});
	};
	image.src = favicon;
	tab.icon.replaceChildren(image);
}

export function renderTab(tab: Tab) {
	renderIcon(tab);
	refreshBrowserView();
}

function applyTabMute(tab: Tab, muted: boolean) {
	tab.muted = muted;
	tab.audio.setVolume(muted ? 0 : 1);
	renderTab(tab);
}

export function setTabMuted(tab: Tab, muted: boolean) {
	tab.manualMuted = muted;
	applyTabMute(tab, muted);
}

export function setActiveMuted(muted: boolean): void {
	const { active } = browserState;
	if (!active) return;
	active.manualMuted = undefined;
	applyTabMute(active, muted);
}

export function activeTabMuted(): boolean {
	return browserState.active?.muted ?? false;
}

export function renderActive(updateAddress: boolean) {
	const { active, tabs, ui } = browserState;
	if (!ui || !active) return;
	setActiveTabPrivate(active.private);
	const { url } = displayed(active);
	if (updateAddress) ui.address.value = url;
	const pair = currentPair();
	const shown = pair ? [pair.first, pair.second] : [active];
	const showInternal = shown.some((tab) => {
		const pageUrl = displayed(tab).url;
		return Boolean(internalRoute(pageUrl) || isInternalUrl(pageUrl));
	});
	const showFrames = shown.some((tab) => Boolean(displayed(tab).url) && !tab.local);
	ui.start.hidden = !!url;
	ui.internal.hidden = !showInternal;
	ui.frames.hidden = !showFrames;
	ui.frames.setAttribute(
		'aria-busy',
		String(Boolean(active.session.pending || active.session.restoring)),
	);
	ui.back.disabled = !active.trail.canBack;
	ui.forward.disabled = !active.trail.canForward;
	ui.reload.disabled = !url;
	for (const tab of tabs) {
		if (!tab.session.frame) continue;
		const selected = tab === active;
		const pane = pair ? paneOf(tab) : selected ? 0 : undefined;
		const visible = pair ? pane !== undefined : selected;
		const showFrame = visible && Boolean(displayed(tab).url) && !tab.local;
		tab.session.frame.element.hidden = !showFrame;
		if (pane !== undefined) tab.session.frame.element.dataset.splitPane = String(pane);
		else delete tab.session.frame.element.dataset.splitPane;
	}
	syncSplitLayout();
	applyActiveZoom();
	refreshBrowserView();
}

export function updatePage(tab: Tab, before: Page) {
	const after = displayed(tab);
	if (after.url !== before.url && !tab.private) {
		applySitePreferences(tab, after.url, {
			preserveZoom: siteHost(after.url) === siteHost(before.url),
		});
	}
	renderTab(tab);
	if (tab === browserState.active) {
		renderActive(before.url !== after.url);
		if (before.url !== after.url) publish('pagechange', after);
		else if (before.title !== after.title) publish('pagetitle', after);
	} else if (isTabVisible(tab)) {
		renderActive(false);
	}
	saveSession();
}
