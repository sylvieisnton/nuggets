import { isInternalUrl } from '../../pages/routes';
import { copyText } from '../../shared/clipboard';
import { menuSections, showContextMenu, type ContextMenuEntry } from '../../shared/context-menu';
import { closeTabsBelowLabel } from '../../tabs/actions';
import { doubleClickCloseTabEnabled } from '../../tabs/preferences';
import {
	addTabToGroup,
	createGroupFromTab,
	editGroupDialog,
	isTabHidden,
	pruneGroupIfEmpty,
	removeTabFromGroup,
	syncGroupHeaders,
} from './groups';
import { reloadTab } from './navigation';
import { renderTab, setTabMuted } from './render';
import { selectTab } from './selection';
import { saveSession } from './session';
import { sleepable, sleepTab, wakeTab } from './sleep';
import { currentPair, pairOf } from './splits';
import { exitSplitView, splitWith } from './split-actions';
import { browserState, displayed, type Tab } from './state';
import { closeTab, closeTabs, openTab, placeTab, restoreTab } from './tabs';

export type TabMenuTarget = {
	url: string;
	title: string;
	active: boolean;
	icon: HTMLImageElement | null;
};

let tabMenuExtras: (target: TabMenuTarget) => ContextMenuEntry[] = () => [];

export function setTabMenuExtras(extras: (target: TabMenuTarget) => ContextMenuEntry[]): void {
	tabMenuExtras = extras;
}

function showTabMenu(tab: Tab, event: MouseEvent) {
	const { active, tabs } = browserState;
	const index = tabs.indexOf(tab);
	const vertical = browserState.ui?.tabs.getAttribute('aria-orientation') === 'vertical';
	const rtl = getComputedStyle(tab.button).direction === 'rtl';
	const url = displayed(tab).url;
	const opening: ContextMenuEntry[] = [
		{
			label: 'New tab below',
			icon: 'plus',
			action: () => openTab('', false, tabs.indexOf(tab) + 1, { private: tab.private }),
		},
		{
			label: 'New private tab',
			icon: 'eye-off',
			action: () => openTab('', false, tabs.indexOf(tab) + 1, { private: true }),
		},
	];
	if (!tab.private && url && !isInternalUrl(url)) {
		opening.push({
			label: 'Open in private tab',
			icon: 'eye-off',
			action: () => openTab(url, false, tabs.indexOf(tab) + 1, { private: true }),
		});
	}
	const page: ContextMenuEntry[] = [
		{
			label: 'Refresh',
			icon: 'reload',
			action: () => {
				if (tab.sleeping) wakeTab(tab);
				else reloadTab(tab);
				tab.button.focus();
			},
		},
		{
			label: 'Duplicate tab',
			icon: 'copy',
			action: () => {
				const duplicate = openTab(displayed(tab).url, false, tabs.indexOf(tab) + 1, {
					private: tab.private,
				});
				if (duplicate && displayed(duplicate).url) duplicate.button.focus();
			},
		},
		{
			label: 'Copy tab URL',
			icon: 'copy',
			disabled: !displayed(tab).url,
			action: () => {
				const url = displayed(tab).url;
				if (url) void copyText(url);
				tab.button.focus();
			},
		},
		...tabMenuExtras({
			url,
			title: displayed(tab).title,
			active: tab === active,
			icon: tab.icon.querySelector('img'),
		}),
	];
	const state: ContextMenuEntry[] = [
		{
			label: tab.pinned ? 'Unpin tab' : 'Pin tab',
			icon: 'pin',
			action: () => {
				const pair = pairOf(tab);
				const members = pair ? [pair.first, pair.second] : [tab];
				const nextPinned = !tab.pinned;
				if (nextPinned) {
					const clearedGroups = new Set<string>();
					for (const item of members) {
						if (!item.group) continue;
						clearedGroups.add(item.group);
						item.group = undefined;
					}
					for (const groupId of clearedGroups) pruneGroupIfEmpty(groupId);
				}
				for (const item of members) item.pinned = nextPinned;
				placeTab(tab, nextPinned ? tabs.length : 0);
				for (const item of members) renderTab(item);
				syncGroupHeaders();
				saveSession();
				tab.button.focus();
			},
		},
		{
			label: tab.muted ? 'Unmute tab' : 'Mute tab',
			icon: tab.muted ? 'volume' : 'volume-x',
			action: () => {
				setTabMuted(tab, !tab.muted);
				tab.button.focus();
			},
		},
		{
			label: 'Sleep tab',
			icon: 'moon',
			disabled: !sleepable(tab),
			action: () => {
				sleepTab(tab);
				tab.button.focus();
			},
		},
		{
			label: 'Sleep other tabs',
			icon: 'moon',
			disabled: !tabs.some((other) => other !== tab && sleepable(other)),
			action: () => {
				for (const other of tabs.filter((item) => item !== tab && sleepable(item)))
					sleepTab(other);
				tab.button.focus();
			},
		},
	];
	const grouping: ContextMenuEntry[] = [];
	const view: ContextMenuEntry[] = [];
	if (!tab.pinned) {
		if (tab.group) {
			const group = browserState.groups.get(tab.group);
			grouping.push({
				label: 'Remove from group',
				icon: 'ungroup',
				action: () => {
					removeTabFromGroup(tab);
					tab.button.focus();
				},
			});
			if (group) {
				grouping.push({
					label: 'Edit group...',
					icon: 'pencil',
					action: () => editGroupDialog(group, tab.button),
				});
			}
		}
		grouping.push({
			label: tab.group ? 'Move to new group...' : 'New group from tab...',
			icon: 'folder',
			action: () => createGroupFromTab(tab),
		});
		for (const group of browserState.groups.values()) {
			if (group.id === tab.group) continue;
			grouping.push({
				label: `Add to group: ${group.name}`,
				icon: 'folder',
				action: () => {
					addTabToGroup(tab, group.id);
					tab.button.focus();
				},
			});
		}
	}
	const tabPair = pairOf(tab);
	if (tabPair && tabPair === currentPair()) {
		view.push({
			label: 'Exit split view',
			icon: 'split',
			action: () => {
				exitSplitView();
				tab.button.focus();
			},
		});
	} else if (browserState.active && tab !== browserState.active) {
		view.push({
			label: 'Open in split view',
			icon: 'split',
			action: () => {
				splitWith(tab);
				tab.button.focus();
			},
		});
	}
	const closing: ContextMenuEntry[] = [
		{
			label: 'Close tab',
			icon: 'x',
			action: () => {
				tab.button.focus();
				closeTab(tab);
			},
		},
	];
	if (tabs.length > 1) {
		closing.push({
			label: 'Close other tabs',
			icon: 'x',
			action: () => closeTabs(tab, 'others'),
		});
	}
	if (index !== -1 && index < tabs.length - 1) {
		closing.push({
			label: closeTabsBelowLabel(vertical, rtl),
			icon: 'x',
			action: () => closeTabs(tab, 'below'),
		});
	}
	const reopening: ContextMenuEntry[] = [
		{
			label: 'Reopen closed tab',
			icon: 'restore',
			disabled: !browserState.closed.length,
			action: () => restoreTab(),
		},
	];
	const entries = menuSections<ContextMenuEntry>(
		opening,
		page,
		state,
		grouping,
		view,
		closing,
		reopening,
	);
	showContextMenu(tab.button, event, entries);
}

export function tabPointerDown(tab: Tab, event: PointerEvent) {
	const target = event.target as Node;
	if (tab.closeButton.contains(target) || tab.audioButton.contains(target)) return;
	if (event.pointerType !== 'touch' && event.button === 0) selectTab(tab);
}

export function tabClick(tab: Tab, event: MouseEvent) {
	if (event.target instanceof Node && tab.closeButton.contains(event.target)) closeTab(tab);
	else if (event.target instanceof Node && tab.audioButton.contains(event.target))
		setTabMuted(tab, !tab.muted);
	else selectTab(tab);
}

export function tabAuxClick(tab: Tab, event: MouseEvent) {
	if (event.button !== 1) return;
	event.preventDefault();
	closeTab(tab);
}

export function tabDblClick(tab: Tab, event: MouseEvent) {
	if (!doubleClickCloseTabEnabled() || tab.pinned) return;
	if (event.target instanceof Node) {
		if (tab.closeButton.contains(event.target) || tab.audioButton.contains(event.target))
			return;
	}
	closeTab(tab);
}

export function tabContextMenu(tab: Tab, event: MouseEvent) {
	showTabMenu(tab, event);
}

export function tabKeyDown(tab: Tab, event: KeyboardEvent) {
	if (event.altKey || event.ctrlKey || event.metaKey) return;
	const visible = browserState.tabs.filter((item) => !isTabHidden(item));
	const index = visible.indexOf(tab);
	let next: Tab | undefined;
	switch (event.key) {
		case 'ArrowUp':
		case 'ArrowLeft':
			if (index !== -1) next = visible[(index + visible.length - 1) % visible.length];
			break;
		case 'ArrowDown':
		case 'ArrowRight':
			if (index !== -1) next = visible[(index + 1) % visible.length];
			break;
		case 'Home':
			next = visible[0];
			break;
		case 'End':
			next = visible[visible.length - 1];
			break;
		case 'Delete':
			event.preventDefault();
			closeTab(tab);
			return;
		case 'm':
		case 'M':
			if (!tab.playing && !tab.muted) return;
			event.preventDefault();
			setTabMuted(tab, !tab.muted);
			return;
		default:
			return;
	}
	event.preventDefault();
	if (next) {
		selectTab(next);
		next.button.focus();
	}
}
