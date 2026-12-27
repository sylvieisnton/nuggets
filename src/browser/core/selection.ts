import { applySitePreferences } from '../../settings/site-settings';
import { publish } from './dom';
import { isTabHidden, syncGroupHeaders } from './groups';
import { renderActive, renderTab } from './render';
import { saveSession } from './session';
import { wakeTab } from './sleep';
import { currentPair, dispatchSplitChange, visibleSplitSignature } from './splits';
import { browserState, displayed, type Tab } from './state';

export function focusSplitTab(tab: Tab): void {
	const pair = currentPair();
	if (!pair || (pair.first !== tab && pair.second !== tab)) return;
	if (tab !== browserState.active) selectTab(tab);
}

export function focusTabElement(element: Element | null): void {
	if (!element) return;
	const tab = browserState.tabs.find((item) => item.button === element);
	if (tab) focusSplitTab(tab);
}

export function selectTab(tab: Tab, reveal = false) {
	const { active } = browserState;
	if (tab === active) return;
	const before = visibleSplitSignature();
	const previousPair = currentPair();
	if (reveal && tab.group) {
		const group = browserState.groups.get(tab.group);
		if (group && group.collapsed) {
			group.collapsed = false;
			syncGroupHeaders();
		}
	}
	if (active) active.lastActive = Date.now();
	if (active && browserState.ui) {
		active.query = browserState.ui.query.value;
		active.address =
			browserState.ui.address.value !== displayed(active).url
				? browserState.ui.address.value
				: undefined;
	}
	browserState.active = tab;
	const pair = currentPair();
	const focusSwitch = Boolean(previousPair && pair === previousPair);
	const preferenceTargets = pair ? [pair.first, pair.second] : [tab];
	for (const target of preferenceTargets) {
		if (!target.private)
			applySitePreferences(target, displayed(target).url, { preserveZoom: true });
	}
	renderTab(tab);
	renderActive(true);
	const ui = browserState.ui;
	if (ui) {
		ui.query.value = tab.query ?? '';
		if (tab.address !== undefined) ui.address.value = tab.address;
	}
	publish('pagechange', focusSwitch ? { ...displayed(tab), focus: true } : displayed(tab));
	saveSession();
	if (before !== visibleSplitSignature()) dispatchSplitChange();
	if (pair) {
		wakeTab(pair.first);
		wakeTab(pair.second);
	} else {
		wakeTab(tab);
	}
}

export function selectTabByIndex(index: number): boolean {
	const tab = browserState.tabs[index];
	if (!tab) return false;
	selectTab(tab, true);
	return true;
}

export function selectTabNumber(number: number): boolean {
	if (!Number.isInteger(number) || number < 1 || number > 9) return false;
	if (number === 9) {
		const last = browserState.tabs[browserState.tabs.length - 1];
		if (!last) return false;
		selectTab(last, true);
		return true;
	}
	return selectTabByIndex(number - 1);
}

export function cycleTab(offset: number): void {
	const visible = browserState.tabs.filter((tab) => !isTabHidden(tab));
	if (!visible.length) return;
	const current = browserState.active ? visible.indexOf(browserState.active) : -1;
	const index = (((current + offset) % visible.length) + visible.length) % visible.length;
	selectTab(visible[index]);
}

export function activeTabUrl(): string {
	return browserState.active ? displayed(browserState.active).url : '';
}

export function tabSearchItems() {
	const { active } = browserState;
	return browserState.tabs.map((tab) => {
		const page = displayed(tab);
		return {
			title: page.title,
			url: page.url,
			active: tab === active,
			private: tab.private,
			icon: tab.icon.cloneNode(true) as HTMLElement,
			select: () => {
				selectTab(tab, true);
				tab.button.focus();
			},
		};
	});
}
