import { storage } from '../../shared/storage';
import {
	parseSession,
	serializeSession,
	sessionKey,
	sessionVersion,
	type BrowserSession,
} from '../../tabs/session';
import { isPersistedTab } from '../../tabs/private';
import type { SessionGroup } from '../../tabs/groups';
import { browserState, displayed } from './state';

export function saveSession(): void {
	const { active, closed, groups, sessionReady, splits, tabs } = browserState;
	if (!sessionReady) return;
	const persistedTabs = tabs.filter((tab) => isPersistedTab(tab));
	const tabsState = persistedTabs.map((tab) => {
		const page = displayed(tab);
		return {
			url: page.url,
			title: page.title,
			pinned: tab.pinned,
			zoom: tab.zoom,
			group: tab.pinned ? undefined : tab.group,
		};
	});
	const usedGroups = new Set(
		persistedTabs.map((tab) => tab.group).filter((id): id is string => id !== undefined),
	);
	const groupsState: SessionGroup[] = [];
	for (const group of groups.values()) {
		if (usedGroups.has(group.id)) groupsState.push({ ...group });
	}
	const closedState = closed.map(({ url, title, pinned, index, closedAt }) => ({
		url,
		title,
		pinned,
		index,
		closedAt,
	}));
	let activeIndex = 0;
	if (active && persistedTabs.length) {
		const position = tabs.indexOf(active);
		activeIndex = persistedTabs.filter((tab) => tabs.indexOf(tab) < position).length;
		activeIndex = Math.max(0, Math.min(activeIndex, persistedTabs.length - 1));
	}
	const session: BrowserSession = {
		version: sessionVersion,
		tabs: tabsState,
		active: activeIndex,
		closed: closedState,
	};
	if (groupsState.length) session.groups = groupsState;
	const splitsState: [number, number][] = [];
	for (const pair of splits) {
		const firstIndex = persistedTabs.indexOf(pair.first);
		const secondIndex = persistedTabs.indexOf(pair.second);
		if (firstIndex !== -1 && secondIndex !== -1 && firstIndex !== secondIndex) {
			splitsState.push([firstIndex, secondIndex]);
		}
	}
	if (splitsState.length) session.splits = splitsState;
	try {
		storage[sessionKey] = serializeSession(session);
	} catch {}
}

export function readSavedSession(): BrowserSession | undefined {
	try {
		return parseSession(storage[sessionKey]);
	} catch {
		return undefined;
	}
}
