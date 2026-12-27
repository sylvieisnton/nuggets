import { openGroupDialog } from '../../tabs/group-dialog';
import {
	createGroupId,
	defaultGroupColor,
	groupColors,
	groupRange,
	type GroupColorId,
	type TabGroup,
} from '../../tabs/groups';
import { showContextMenu, type ContextMenuEntry } from '../../shared/context-menu';
import { refreshBrowserView } from '../browser-view';
import { saveSession } from './session';
import { pairOf } from './splits';
import { browserState, type GroupStripItem, type Tab } from './state';
import { closeTabsList, openTab, placeTab } from './tabs';

export function groupForTab(tab: Tab): TabGroup | undefined {
	if (!tab.group || tab.pinned) return undefined;
	return browserState.groups.get(tab.group);
}

export function isTabHidden(tab: Tab): boolean {
	return groupForTab(tab)?.collapsed === true;
}

export function pruneGroupIfEmpty(groupId: string) {
	if (browserState.tabs.some((tab) => tab.group === groupId && !tab.pinned)) return;
	browserState.groups.delete(groupId);
	browserState.groupViews.delete(groupId);
}

function pruneEmptyGroups() {
	for (const id of [...browserState.groups.keys()]) pruneGroupIfEmpty(id);
}

export function toggleGroup(item: GroupStripItem) {
	const current = browserState.groups.get(item.group.id);
	if (!current) return;
	current.collapsed = !current.collapsed;
	syncGroupHeaders();
	saveSession();
}

export function groupContextMenu(item: GroupStripItem, event: MouseEvent) {
	const current = browserState.groups.get(item.group.id);
	if (!current) return;
	const header = event.currentTarget as HTMLElement;
	showGroupMenu(current, event, header);
}

export function groupKeyDown(item: GroupStripItem, event: KeyboardEvent) {
	if (event.key !== 'ArrowDown' && event.key !== 'ArrowRight') return;
	const groupId = item.group.id;
	const first = browserState.tabs.find(
		(tab) => tab.group === groupId && !tab.pinned && !isTabHidden(tab),
	);
	if (!first) return;
	event.preventDefault();
	first.button.focus();
}

export function syncGroupHeaders() {
	if (!browserState.ui) return;
	pruneEmptyGroups();
	for (const tab of browserState.tabs) {
		if (tab.pinned && tab.group) tab.group = undefined;
		if (tab.group && !browserState.groups.has(tab.group)) tab.group = undefined;
	}
	refreshBrowserView();
}

function nextGroupColor(): GroupColorId {
	const used = new Set([...browserState.groups.values()].map((group) => group.color));
	return groupColors.find((color) => !used.has(color.id))?.id ?? defaultGroupColor;
}

function regroupMembers(tab: Tab, groupId: string | undefined, anchorGroupId: string) {
	const pair = pairOf(tab);
	const members = pair ? [pair.first, pair.second] : [tab];
	const previousGroups = new Set(
		members.map((item) => item.group).filter((id): id is string => id !== undefined),
	);
	for (const item of members) item.group = groupId;
	const others = browserState.tabs.filter((item) => !members.includes(item));
	const range = groupRange(others, anchorGroupId);
	const blockStart = Math.min(...members.map((item) => browserState.tabs.indexOf(item)));
	const fallback = browserState.tabs
		.slice(0, blockStart)
		.filter((item) => !members.includes(item)).length;
	placeTab(tab, range ? range.end + 1 : fallback, { relative: 'others' });
	return previousGroups;
}

export function addTabToGroup(tab: Tab, groupId: string) {
	if (tab.pinned || !browserState.tabs.includes(tab) || !browserState.groups.has(groupId)) return;
	for (const previous of regroupMembers(tab, groupId, groupId)) {
		if (previous !== groupId) pruneGroupIfEmpty(previous);
	}
	syncGroupHeaders();
	saveSession();
}

export function removeTabFromGroup(tab: Tab) {
	const groupId = tab.group;
	if (!groupId) return;
	regroupMembers(tab, undefined, groupId);
	pruneGroupIfEmpty(groupId);
	syncGroupHeaders();
	saveSession();
}

export function editGroupDialog(group: TabGroup, anchor?: HTMLElement) {
	openGroupDialog({
		title: 'Edit group',
		submitLabel: 'Save group',
		name: group.name,
		color: group.color,
		onSave: ({ name, color }) => {
			const current = browserState.groups.get(group.id);
			if (!current) return;
			current.name = name;
			current.color = color;
			syncGroupHeaders();
			saveSession();
			anchor?.focus();
		},
	});
}

export function createGroupFromTab(tab: Tab) {
	if (tab.pinned || !browserState.tabs.includes(tab)) return;
	openGroupDialog({
		title: 'New group',
		submitLabel: 'Create group',
		name: '',
		color: nextGroupColor(),
		onSave: ({ name, color }) => {
			if (!browserState.tabs.includes(tab)) return;
			const id = createGroupId(browserState.groups.keys());
			browserState.groups.set(id, { id, name, color, collapsed: false });
			addTabToGroup(tab, id);
			tab.button.focus();
		},
	});
}

function ungroupGroup(groupId: string) {
	if (!browserState.groups.has(groupId)) return;
	for (const tab of browserState.tabs) {
		if (tab.group === groupId) tab.group = undefined;
	}
	browserState.groups.delete(groupId);
	browserState.groupViews.delete(groupId);
	syncGroupHeaders();
	saveSession();
}

function closeGroup(groupId: string) {
	const targets = browserState.tabs.filter((tab) => tab.group === groupId && !tab.pinned);
	if (!targets.length) {
		pruneGroupIfEmpty(groupId);
		syncGroupHeaders();
		return;
	}
	closeTabsList(targets);
	browserState.active?.button.focus();
}

function showGroupMenu(group: TabGroup, event: MouseEvent, header: HTMLElement) {
	const entries: ContextMenuEntry[] = [
		{
			label: 'Edit group...',
			icon: 'pencil',
			action: () => editGroupDialog(group, header),
		},
		{
			label: group.collapsed ? 'Expand group' : 'Collapse group',
			icon: group.collapsed ? 'down' : 'up',
			action: () => {
				const current = browserState.groups.get(group.id);
				if (!current) return;
				current.collapsed = !current.collapsed;
				syncGroupHeaders();
				saveSession();
				header.focus();
			},
		},
		'separator',
	];
	const { active } = browserState;
	if (active && !active.pinned && active.group !== group.id) {
		const target = active;
		entries.push({
			label: 'Add current tab',
			icon: 'plus',
			action: () => addTabToGroup(target, group.id),
		});
	}
	entries.push(
		{
			label: 'Ungroup',
			icon: 'ungroup',
			action: () => {
				ungroupGroup(group.id);
				browserState.active?.button.focus();
			},
		},
		{
			label: 'Close group',
			icon: 'x',
			action: () => closeGroup(group.id),
		},
	);
	showContextMenu(header, event, entries);
}

export function tabGroupList(): { id: string; name: string }[] {
	return [...browserState.groups.values()].map(({ id, name }) => ({ id, name }));
}

export function newTabInGroup(groupId: string): void {
	const group = browserState.groups.get(groupId);
	if (!group) return;
	group.collapsed = false;
	const tab = openTab('', false, browserState.tabs.length, {
		private: browserState.active?.private === true,
	});
	if (tab) addTabToGroup(tab, groupId);
}

export function newTabInNewGroup(): void {
	const tab = openTab('', false, browserState.tabs.length, {
		private: browserState.active?.private === true,
	});
	if (tab) createGroupFromTab(tab);
}
