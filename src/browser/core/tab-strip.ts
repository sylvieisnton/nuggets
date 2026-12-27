import { formatTabLabel } from '../../tabs/sleep';
import { groupColorValue, groupHeaderLabel, type TabGroup } from '../../tabs/groups';
import type { GroupVisual, TabStripCallbacks, TabVisual } from '../browser-view';
import { groupContextMenu, groupForTab, groupKeyDown, toggleGroup } from './groups';
import { currentPair, pairOf, paneInPair } from './splits';
import { browserState, displayed, type GroupStripItem, type StripItem, type Tab } from './state';
import { attachTab } from './tabs';
import {
	tabAuxClick,
	tabClick,
	tabContextMenu,
	tabDblClick,
	tabKeyDown,
	tabPointerDown,
} from './tab-menu';

function isGroupItem(item: StripItem): item is GroupStripItem {
	return 'kind' in item;
}

function stripItems(): StripItem[] {
	const items: StripItem[] = [];
	const placed = new Set<string>();
	for (const tab of browserState.tabs) {
		const group = groupForTab(tab);
		if (group && !placed.has(group.id)) {
			placed.add(group.id);
			let view = browserState.groupViews.get(group.id);
			if (!view) {
				view = { kind: 'group', group };
				browserState.groupViews.set(group.id, view);
			} else {
				view.group = group;
			}
			items.push(view);
		}
		items.push(tab);
	}
	return items;
}

function tabVisual(tab: Tab): TabVisual {
	const active = browserState.active;
	const page = displayed(tab);
	const group = groupForTab(tab);
	const pair = pairOf(tab);
	const label = formatTabLabel(page.title, {
		muted: tab.muted,
		sleeping: tab.sleeping,
		playing: tab.playing,
		private: tab.private,
	});
	return {
		tabId: tab.tabId,
		pinned: tab.pinned,
		private: tab.private,
		loading: Boolean(
			!tab.local && !tab.sleeping && (tab.session.pending || tab.session.restoring),
		),
		muted: tab.muted,
		playing: tab.playing,
		sleeping: tab.sleeping,
		active: tab === active,
		splitPane: paneInPair(tab),
		splitCurrent: pair !== undefined && pair === currentPair(),
		grouped: Boolean(group),
		groupColor: group ? groupColorValue(group.color) : undefined,
		groupId: group?.id,
		groupHidden: group?.collapsed === true,
		title: page.title,
		label,
		audioSymbol: tab.muted ? 'volume-x' : 'volume',
		audioLabel: tab.muted ? 'Unmute tab' : 'Mute tab',
	};
}

function groupVisual(group: TabGroup): GroupVisual {
	const count = browserState.tabs.reduce(
		(total, tab) => total + (tab.group === group.id && !tab.pinned ? 1 : 0),
		0,
	);
	const collapsed = group.collapsed === true;
	return {
		id: group.id,
		name: group.name,
		colorValue: groupColorValue(group.color),
		count,
		collapsed,
		active: browserState.active?.group === group.id,
		ariaLabel: groupHeaderLabel(group, count),
		title: `${group.name} group. Click to ${collapsed ? 'expand' : 'collapse'}.`,
	};
}

export function createTabStripSource(): TabStripCallbacks<StripItem> {
	return {
		items: stripItems,
		isGroup: isGroupItem,
		tab: (item) => {
			if (isGroupItem(item)) throw new Error('Expected a tab item');
			return tabVisual(item);
		},
		group: (item) => {
			if (!isGroupItem(item)) throw new Error('Expected a group item');
			return groupVisual(item.group);
		},
		attach: (item, refs) => {
			if (!isGroupItem(item)) attachTab(item, refs);
		},
		onTabPointerDown: (item, event) => {
			if (!isGroupItem(item)) tabPointerDown(item, event);
		},
		onTabClick: (item, event) => {
			if (!isGroupItem(item)) tabClick(item, event);
		},
		onTabAuxClick: (item, event) => {
			if (!isGroupItem(item)) tabAuxClick(item, event);
		},
		onTabDblClick: (item, event) => {
			if (!isGroupItem(item)) tabDblClick(item, event);
		},
		onTabContextMenu: (item, event) => {
			if (!isGroupItem(item)) tabContextMenu(item, event);
		},
		onTabKeyDown: (item, event) => {
			if (!isGroupItem(item)) tabKeyDown(item, event);
		},
		onGroupClick: (item) => {
			if (isGroupItem(item)) toggleGroup(item);
		},
		onGroupContextMenu: (item, event) => {
			if (isGroupItem(item)) groupContextMenu(item, event);
		},
		onGroupKeyDown: (item, event) => {
			if (isGroupItem(item)) groupKeyDown(item, event);
		},
	};
}
