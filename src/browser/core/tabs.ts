import { createGameAudio as createFrameAudio } from '../../games/audio';
import { TabTrail } from '../../pages/routes';
import { storage } from '../../shared/storage';
import { bindTabDrag } from '../../tabs/drag';
import { nextActiveTab, tabsToClose } from '../../tabs/actions';
import { resolveTabPlacement } from '../../tabs/groups';
import { animateTabOpen, animateTabShift, tabPositions } from '../../tabs/motion';
import { closeContextMenuFor } from '../../shared/context-menu';
import type { TabPartRefs } from '../browser-view';
import { resolveAddress } from '../address';
import { isTabHidden, pruneGroupIfEmpty, syncGroupHeaders } from './groups';
import { navigateTab } from './navigation';
import { renderActive, renderTab } from './render';
import { selectTab } from './selection';
import { saveSession } from './session';
import { dispatchSplitChange, pairOf, removePair, visibleSplitSignature } from './splits';
import { setSplit } from './split-actions';
import {
	browserState,
	displayed,
	privateStartPage,
	startPage,
	type ClosedTab,
	type SplitPair,
	type Tab,
} from './state';

export function placeTab(tab: Tab, index: number, options: { relative?: 'tabs' | 'others' } = {}) {
	if (!browserState.ui) return;
	const tabs = browserState.tabs;
	const pair = pairOf(tab);
	const moving = pair ? [pair.first, pair.second] : [tab];
	if (tab.pinned) {
		for (const item of moving) item.group = undefined;
	}
	const original = tabs.slice();
	const positions = moving.map((item) => original.indexOf(item)).filter((pos) => pos !== -1);
	const oldStart = positions.length ? Math.min(...positions) : -1;
	const others = original.filter((item) => !moving.includes(item));
	let target: number;
	if (options.relative === 'others') {
		target = index;
	} else if (oldStart === -1) {
		target = index;
	} else if (index > oldStart) {
		target = index - moving.length + 1;
	} else {
		target = index;
	}
	target = resolveTabPlacement(others, target, tab);
	target = snapOutsidePairs(others, target, original, moving);
	others.splice(target, 0, ...moving);
	tabs.splice(0, tabs.length, ...others);
	syncGroupHeaders();
}

function snapOutsidePairs(others: Tab[], target: number, original: Tab[], moving: Tab[]): number {
	for (let start = 0; start + 1 < others.length; start += 1) {
		const pair = pairOf(others[start]);
		if (!pair || pair.first !== others[start] || pair.second !== others[start + 1]) continue;
		if (target !== start + 1) continue;
		const positions = moving
			.map((item) => original.indexOf(item))
			.filter((position) => position !== -1);
		if (!positions.length) return start + 2;
		const movingStart = Math.min(...positions);
		const pairStart = Math.min(original.indexOf(pair.first), original.indexOf(pair.second));
		return movingStart < pairStart ? start : start + 2;
	}
	return target;
}

export function activeTabMove(offset: -1 | 1) {
	const tab = browserState.active;
	if (!tab) return;
	const pair = pairOf(tab);
	const block = pair ? [pair.first, pair.second] : [tab];
	const units: Tab[][] = [];
	for (const item of browserState.tabs) {
		if (item.pinned !== tab.pinned || isTabHidden(item)) continue;
		if (block.includes(item)) {
			if (!units.includes(block)) units.push(block);
			continue;
		}
		units.push([item]);
	}
	const index = units.indexOf(block);
	if (index === -1) return;
	const target = units[index + offset];
	if (!target) return;
	const targetTab = offset < 0 ? target[0] : target[target.length - 1];
	return () => {
		if (
			browserState.active !== tab ||
			!browserState.tabs.includes(tab) ||
			!browserState.tabs.includes(targetTab)
		)
			return;
		placeTab(tab, browserState.tabs.indexOf(targetTab));
		saveSession();
		tab.button.focus();
	};
}

function closedTabEntry(tab: Tab, index: number): ClosedTab {
	const page = displayed(tab);
	return {
		url: page.url,
		title: page.title || page.url || 'New Tab',
		pinned: tab.pinned,
		index,
		closedAt: Date.now(),
		icon: tab.icon.innerHTML,
	};
}

export function closeTab(tab: Tab) {
	const { tabs } = browserState;
	const index = tabs.indexOf(tab);
	if (index === -1) return;
	const before = visibleSplitSignature();
	const focusTab = tab.button === document.activeElement;
	const pair = pairOf(tab);
	if (pair) removePair(pair);
	const positions = tabPositions(tabs.filter((item) => item !== tab).map((item) => item.button));
	if (!tab.private) {
		browserState.closed.push(closedTabEntry(tab, index));
		if (browserState.closed.length > 40) browserState.closed.shift();
	}
	tabs.splice(index, 1);
	closeContextMenuFor(tab.button);
	tab.button.remove();
	tab.session.frame?.dispose();
	tab.audio.dispose();
	if (tab.group) pruneGroupIfEmpty(tab.group);
	syncGroupHeaders();
	animateTabShift(positions);
	if (tab !== browserState.active) {
		if (before !== visibleSplitSignature()) {
			renderActive(false);
			dispatchSplitChange();
		}
		if (focusTab) browserState.active?.button.focus();
		saveSession();
		return;
	}
	browserState.active = undefined;
	const next = tabs[index] ?? tabs[index - 1];
	if (next) {
		selectTab(next, true);
		if (focusTab) next.button.focus();
	} else {
		newTab();
	}
	saveSession();
}

export function closeTabsList(targets: Tab[], focusTarget?: Tab) {
	if (!targets.length) return;
	const before = visibleSplitSignature();
	const closing = new Set(targets);
	const next = nextActiveTab(browserState.tabs, browserState.active, targets);
	const activeClosing = browserState.active !== undefined && closing.has(browserState.active);
	const removedPairs = new Set<SplitPair>();
	for (const tab of targets) {
		const pair = pairOf(tab);
		if (!pair || removedPairs.has(pair)) continue;
		removedPairs.add(pair);
		removePair(pair);
	}
	const positions = tabPositions(
		browserState.tabs.filter((tab) => !closing.has(tab)).map((tab) => tab.button),
	);
	for (const tab of [...targets].reverse()) {
		if (tab.private) continue;
		browserState.closed.push(closedTabEntry(tab, browserState.tabs.indexOf(tab)));
		if (browserState.closed.length > 40) browserState.closed.shift();
	}
	for (const tab of targets) {
		closeContextMenuFor(tab.button);
		tab.button.remove();
		tab.session.frame?.dispose();
		tab.audio.dispose();
	}
	for (const tab of targets) {
		const index = browserState.tabs.indexOf(tab);
		if (index !== -1) browserState.tabs.splice(index, 1);
	}
	for (const tab of targets) {
		if (tab.group) pruneGroupIfEmpty(tab.group);
	}
	syncGroupHeaders();
	animateTabShift(positions);
	if (activeClosing) {
		browserState.active = undefined;
		if (next) selectTab(next, true);
		else newTab();
	}
	if (!activeClosing && before !== visibleSplitSignature()) {
		renderActive(false);
		dispatchSplitChange();
	}
	focusTarget?.button.focus();
	saveSession();
}

export function closeTabs(target: Tab, mode: 'others' | 'below') {
	const targets = tabsToClose(browserState.tabs, target, mode);
	if (!targets.length) return;
	closeTabsList(targets, target);
}

export function newTabInSplit(): void {
	const first = browserState.active;
	if (!first) return;
	const created = openTab('', first.pinned, browserState.tabs.indexOf(first) + 1, {
		private: first.private,
	});
	if (created) setSplit(first, created, first);
}

export function attachTab(tab: Tab, refs: TabPartRefs) {
	tab.button = refs.button;
	tab.title = refs.title;
	tab.icon = refs.icon;
	tab.privateIcon = refs.privateIcon;
	tab.audioButton = refs.audioButton;
	tab.sleepIcon = refs.sleepIcon;
	tab.closeButton = refs.closeButton;
	bindTabDrag(refs.button, (target, targetIndex) => {
		if (!browserState.tabs.includes(tab)) return;
		const index =
			targetIndex ?? browserState.tabs.findIndex((other) => other.button === target);
		if (index !== -1) {
			placeTab(tab, index);
			saveSession();
		}
	});
}

export function addTab(pinned: boolean, index: number, isPrivate = false): Tab {
	browserState.tabSequence += 1;
	const tab: Tab = {
		tabId: `tab-${browserState.tabSequence}`,
		button: undefined!,
		title: undefined!,
		icon: undefined!,
		privateIcon: undefined!,
		audioButton: undefined!,
		sleepIcon: undefined!,
		closeButton: undefined!,
		pinned,
		private: isPrivate,
		muted: false,
		playing: false,
		sleeping: false,
		dirtyDocuments: new Set(),
		lastActive: Date.now(),
		audio: createFrameAudio({
			onActivity: (playing) => {
				tab.playing = playing;
				if (!playing) tab.lastActive = Date.now();
				renderTab(tab);
			},
		}),
		session: { page: isPrivate ? privateStartPage : startPage },
		trail: new TabTrail(),
	};
	placeTab(tab, index);
	renderTab(tab);
	return tab;
}

function replayStartAnimation(start: HTMLElement) {
	start.hidden = true;
	void start.offsetWidth;
}

export function openTab(
	url: string,
	pinned: boolean,
	index: number,
	options: { private?: boolean } = {},
) {
	if (!browserState.ui) return;
	const tab = addTab(pinned, index, options.private === true);
	animateTabOpen(tab.button);
	if (url) navigateTab(tab, resolveAddress(url, storage.engine), true);
	else replayStartAnimation(browserState.ui.start);
	selectTab(tab);
	if (!url) browserState.ui.query.focus();
	saveSession();
	return tab;
}

export function newTab(url?: string, options: { private?: boolean } = {}) {
	const index =
		storage.newtab === 'After current' && browserState.active
			? browserState.tabs.indexOf(browserState.active) + 1
			: browserState.tabs.length;
	openTab(url?.trim() ?? '', false, index, options);
}

export function newPrivateTab(url?: string) {
	newTab(url, { private: true });
}

export type RecentlyClosedItem = {
	title: string;
	url: string;
	closedAt: number;
	icon: HTMLElement;
	restore: () => void;
};

export function recentlyClosedItems(): RecentlyClosedItem[] {
	return [...browserState.closed].reverse().map((entry) => {
		const icon = document.createElement('span');
		icon.innerHTML = entry.icon;
		return {
			title: entry.title,
			url: entry.url,
			closedAt: entry.closedAt,
			icon,
			restore: () => {
				const index = browserState.closed.indexOf(entry);
				if (index === -1) return;
				browserState.closed.splice(index, 1);
				openTab(entry.url, entry.pinned, entry.index);
			},
		};
	});
}

export function restoreTab() {
	if (!browserState.ui) return;
	const tab = browserState.closed.pop();
	if (tab) openTab(tab.url, tab.pinned, tab.index);
}

export function closeActiveTab() {
	if (browserState.active) closeTab(browserState.active);
}
