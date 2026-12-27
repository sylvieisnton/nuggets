import { internalRoute, isInternalUrl, routes } from '../../pages/routes';
import { icon } from '../../shared/icons';
import { cachedSiteIcon } from '../../shared/site-icons';
import { readEntries } from '../../shared/storage';
import { maxClosedTabs } from '../../tabs/session';
import { orderGroupedTabs } from '../../tabs/groups';
import { refreshBrowserView } from '../browser-view';
import { syncGroupHeaders } from './groups';
import { navigateTab } from './navigation';
import { renderTab } from './render';
import { selectTab } from './selection';
import { readSavedSession } from './session';
import { alignTabState } from './split-actions';
import { browserState, type SplitPair, type Tab } from './state';
import { addTab, newTab } from './tabs';

function closedTabIcon(url: string): string {
	const route = internalRoute(url);
	if (route) return icon(routes[route].icon);
	if (isInternalUrl(url)) return icon('info');
	return icon(url ? 'globe' : 'nuggets');
}

export function restoreSession() {
	const { closed, groups, groupViews, tabs } = browserState;
	const saved = readSavedSession();
	if (saved && saved.tabs.length) {
		groups.clear();
		groupViews.clear();
		const icons = new Map(readEntries('history').map((entry) => [entry.url, entry.favicon]));
		const restored: Tab[] = [];
		saved.tabs.forEach((entry, index) => {
			const tab = addTab(entry.pinned === true, index);
			restored.push(tab);
			tab.session.page = { url: entry.url, title: entry.title || entry.url || 'New Tab' };
			if (entry.zoom !== undefined) tab.zoom = entry.zoom;
			if (internalRoute(entry.url) || isInternalUrl(entry.url)) {
				navigateTab(tab, entry.url, true);
			} else if (entry.url) {
				tab.sleeping = true;
				tab.session.favicon = icons.get(entry.url) ?? cachedSiteIcon(entry.url);
			}
			renderTab(tab);
		});
		for (const entry of saved.groups ?? []) {
			groups.set(entry.id, {
				id: entry.id,
				name: entry.name,
				color: entry.color,
				collapsed: entry.collapsed === true,
			});
		}
		restored.forEach((tab, index) => {
			const entry = saved.tabs[index];
			if (!tab.pinned && entry?.group && groups.has(entry.group)) {
				tab.group = entry.group;
				renderTab(tab);
			}
		});
		const activeIndex = Math.max(0, Math.min(saved.active, restored.length - 1));
		const activeTab = restored[activeIndex];
		const restoredPairs: SplitPair[] = [];
		const pairedTabs = new Set<Tab>();
		for (const entry of saved.splits ?? []) {
			const first = restored[entry[0]];
			const second = restored[entry[1]];
			if (!first || !second || first === second) continue;
			if (pairedTabs.has(first) || pairedTabs.has(second)) continue;
			alignTabState(second, first);
			pairedTabs.add(first);
			pairedTabs.add(second);
			restoredPairs.push({ first, second });
		}
		const pairByTab = new Map<Tab, SplitPair>();
		for (const pair of restoredPairs) {
			pairByTab.set(pair.first, pair);
			pairByTab.set(pair.second, pair);
		}
		const pairOrdered: Tab[] = [];
		const emittedPairs = new Set<SplitPair>();
		for (const tab of restored) {
			const pair = pairByTab.get(tab);
			if (!pair) {
				pairOrdered.push(tab);
				continue;
			}
			if (emittedPairs.has(pair)) continue;
			emittedPairs.add(pair);
			pairOrdered.push(pair.first, pair.second);
		}
		const pinnedTabs = pairOrdered.filter((tab) => tab.pinned);
		const regularTabs = pairOrdered.filter((tab) => !tab.pinned);
		const ordered = orderGroupedTabs([...pinnedTabs, ...regularTabs]);
		if (ordered.some((tab, index) => tab !== tabs[index])) {
			tabs.splice(0, tabs.length, ...ordered);
			refreshBrowserView();
		}
		browserState.splits.splice(0, browserState.splits.length, ...restoredPairs);
		selectTab(activeTab);
		syncGroupHeaders();
		for (const entry of saved.closed ?? []) {
			closed.push({
				url: entry.url,
				title: entry.title || entry.url || 'New Tab',
				pinned: entry.pinned === true,
				index: entry.index,
				closedAt: entry.closedAt,
				icon: closedTabIcon(entry.url),
			});
		}
		while (closed.length > maxClosedTabs) closed.shift();
	} else {
		newTab();
	}
	browserState.sessionReady = true;
}
