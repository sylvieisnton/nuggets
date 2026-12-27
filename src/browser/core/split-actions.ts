import { applySitePreferences } from '../../settings/site-settings';
import { isTabHidden, pruneGroupIfEmpty } from './groups';
import { renderActive } from './render';
import { saveSession } from './session';
import { wakeTab } from './sleep';
import {
	currentPair,
	dispatchSplitChange,
	pairOf,
	removePair,
	visibleSplitSignature,
} from './splits';
import { browserState, displayed, type SplitPair, type Tab } from './state';
import { openTab, placeTab } from './tabs';

export function alignTabState(tab: Tab, source: Tab): void {
	if (tab === source) return;
	const previousGroup = tab.group;
	tab.pinned = source.pinned;
	if (source.pinned) {
		tab.group = undefined;
	} else {
		tab.group =
			source.group && browserState.groups.has(source.group) ? source.group : undefined;
	}
	if (previousGroup && previousGroup !== tab.group) pruneGroupIfEmpty(previousGroup);
}

export function setSplit(first: Tab, second: Tab, primary: Tab = first): boolean {
	if (
		!browserState.tabs.includes(first) ||
		!browserState.tabs.includes(second) ||
		first === second
	)
		return false;
	if (primary !== first && primary !== second) primary = first;
	const before = visibleSplitSignature();
	const firstPair = pairOf(first);
	const secondPair = pairOf(second);
	if (firstPair) removePair(firstPair);
	if (secondPair && secondPair !== firstPair) removePair(secondPair);
	alignTabState(first, primary);
	alignTabState(second, primary);
	if (primary.pinned && primary.group) {
		const groupId = primary.group;
		primary.group = undefined;
		pruneGroupIfEmpty(groupId);
	}
	const pair: SplitPair = { first, second };
	browserState.splits.push(pair);
	let anchor = 0;
	for (const item of browserState.tabs) {
		if (item === primary) break;
		if (item !== first && item !== second) anchor += 1;
	}
	placeTab(first, anchor, { relative: 'others' });
	const now = Date.now();
	first.lastActive = now;
	second.lastActive = now;
	if (first.sleeping) wakeTab(first);
	if (second.sleeping) wakeTab(second);
	if (!first.private) applySitePreferences(first, displayed(first).url, { preserveZoom: true });
	if (!second.private)
		applySitePreferences(second, displayed(second).url, { preserveZoom: true });
	renderActive(false);
	if (before !== visibleSplitSignature()) dispatchSplitChange();
	saveSession();
	return true;
}

export function splitWith(tab: Tab): boolean {
	const active = browserState.active;
	if (!active || tab === active) return false;
	if (!browserState.tabs.includes(active) || !browserState.tabs.includes(tab)) return false;
	const pair = currentPair();
	if (pair && (pair.first === tab || pair.second === tab)) return true;
	if (pair) {
		if (pair.first === active) return setSplit(active, tab, active);
		return setSplit(tab, active, active);
	}
	return setSplit(active, tab, active);
}

export function exitSplitView(): boolean {
	const pair = currentPair();
	if (!pair) return false;
	const before = visibleSplitSignature();
	removePair(pair);
	renderActive(false);
	if (before !== visibleSplitSignature()) dispatchSplitChange();
	saveSession();
	return true;
}

export function toggleSplitView(): boolean {
	if (currentPair()) return exitSplitView();
	const active = browserState.active;
	if (!active) return false;
	const visible = browserState.tabs.filter((tab) => !isTabHidden(tab));
	const index = visible.indexOf(active);
	const next = [...visible.slice(index + 1), ...visible.slice(0, index)].find(
		(tab) => !pairOf(tab),
	);
	if (next) return splitWith(next);
	const first = active;
	const created = openTab('', first.pinned, browserState.tabs.indexOf(first) + 1, {
		private: first.private,
	});
	if (!created) return false;
	return setSplit(first, created, first);
}
