import {
	canSleepTab,
	hasLiveInput,
	sleepDelayMs,
	tabIsIdle,
	tabSleepMinutes,
	tabSleepPinnedEnabled,
} from '../../tabs/sleep';
import { navigateTab } from './navigation';
import { renderTab } from './render';
import { isTabVisible } from './splits';
import { browserState, type Tab } from './state';

export function sleepable(tab: Tab): boolean {
	const { session } = tab;
	return canSleepTab({
		active: isTabVisible(tab),
		pinned: tab.pinned,
		playing: tab.playing,
		formTyped: hasLiveInput(tab.dirtyDocuments),
		sleepable:
			!tab.local &&
			!!session.frame &&
			!session.pending &&
			!session.restoring &&
			!session.loading &&
			!!session.page.url,
		allowPinned: tabSleepPinnedEnabled(),
	});
}

export function sleepTab(tab: Tab) {
	if (!sleepable(tab)) return;
	const { frame, page, favicon, faviconData, visitTime, diverged } = tab.session;
	tab.session = { page, favicon, faviconData, visitTime, diverged };
	tab.sleeping = true;
	tab.dirtyDocuments.clear();
	frame?.dispose();
	tab.audio.dispose();
	renderTab(tab);
}

export function wakeTab(tab: Tab) {
	if (!tab.sleeping) return;
	tab.session.silent = true;
	navigateTab(tab, tab.session.page.url, true);
}

export function sleepIdleTabs() {
	const delay = sleepDelayMs(tabSleepMinutes());
	const now = Date.now();
	for (const tab of browserState.tabs) if (tabIsIdle(tab.lastActive, now, delay)) sleepTab(tab);
}

export function canSleepBackgroundTabs(): boolean {
	return browserState.tabs.some(sleepable);
}

export function sleepBackgroundTabs(): void {
	for (const tab of browserState.tabs.filter(sleepable)) sleepTab(tab);
}
