import { browserState, displayed, type SplitPair, type Tab, type VisibleTab } from './state';

export function pairOf(tab: Tab | undefined): SplitPair | undefined {
	if (!tab) return undefined;
	return browserState.splits.find((pair) => pair.first === tab || pair.second === tab);
}

export function currentPair(): SplitPair | undefined {
	return pairOf(browserState.active);
}

export function splitPeerOf(tab: Tab): Tab | undefined {
	const pair = pairOf(tab);
	if (!pair) return undefined;
	return pair.first === tab ? pair.second : pair.first;
}

export function paneInPair(tab: Tab): 0 | 1 | undefined {
	const pair = pairOf(tab);
	if (!pair) return undefined;
	return pair.first === tab ? 0 : 1;
}

export function paneOf(tab: Tab): 0 | 1 | undefined {
	const pair = currentPair();
	if (!pair) return undefined;
	if (pair.first === tab) return 0;
	if (pair.second === tab) return 1;
	return undefined;
}

export function isTabVisible(tab: Tab): boolean {
	return tab === browserState.active || paneOf(tab) !== undefined;
}

export function visibleSplitSignature(): string {
	const pair = currentPair();
	if (pair) return `pair:${pair.first.tabId}:${pair.second.tabId}`;
	return browserState.active ? `tab:${browserState.active.tabId}` : 'none';
}

export function visibleTabs(): VisibleTab[] {
	const { active } = browserState;
	if (!active) return [];
	const pair = currentPair();
	if (!pair) {
		return [
			{
				button: active.button,
				url: displayed(active).url,
				private: active.private,
				pane: 0,
				active: true,
			},
		];
	}
	return [pair.first, pair.second].map((tab) => ({
		button: tab.button,
		url: displayed(tab).url,
		private: tab.private,
		pane: paneOf(tab) ?? 0,
		active: tab === active,
	}));
}

export function dispatchSplitChange(): void {
	window.dispatchEvent(new CustomEvent('splitchange'));
}

export function isSplitViewActive(): boolean {
	return currentPair() !== undefined;
}

export function removePair(pair: SplitPair): boolean {
	const index = browserState.splits.indexOf(pair);
	if (index === -1) return false;
	browserState.splits.splice(index, 1);
	for (const tab of [pair.first, pair.second]) {
		if (tab !== browserState.active) tab.lastActive = Date.now();
	}
	return true;
}
