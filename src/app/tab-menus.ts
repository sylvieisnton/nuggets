import {
	canSleepBackgroundTabs,
	exitSplitView,
	isSplitViewActive,
	newPrivateTab,
	newTab,
	newTabInGroup,
	newTabInNewGroup,
	newTabInSplit,
	openInternal,
	recentlyClosedItems,
	reloadAllTabs,
	restoreTab,
	setTabMenuExtras,
	sleepBackgroundTabs,
	tabGroupList,
	tabSearchItems,
	toggleSplitView,
} from '../browser/browser';
import { openPalette } from '../browser/palette';
import { readerModeAvailable, readerModeOpen, toggleReaderMode } from '../browser/reader-overlay';
import { menuSections, showContextMenu, type ContextMenuEntry } from '../shared/context-menu';
import { readEntries as list, storage, type Entry as Page } from '../shared/storage';
import { openTabMenu } from '../tabs/menu';
import { $ } from './dom';

type TabMenusOptions = {
	layout: () => void;
	toggleBookmark: (page: Page, image: HTMLImageElement | null) => void;
};

export function bindTabMenus(options: TabMenusOptions) {
	const { layout, toggleBookmark } = options;

	function openTabActions() {
		openTabMenu($('tab-menu'), {
			vertical: storage.layout === 'Vertical',
			openTabs: tabSearchItems,
			recentlyClosed: recentlyClosedItems,
			onToggleVertical: layout,
			splitView: isSplitViewActive(),
			onToggleSplitView: toggleSplitView,
		});
	}
	function reopenEntry(): ContextMenuEntry {
		return {
			label: 'Reopen closed tab',
			icon: 'restore',
			disabled: !recentlyClosedItems().length,
			action: restoreTab,
		};
	}

	const paletteEntry: ContextMenuEntry = {
		label: 'Command palette',
		icon: 'search',
		action: () => openPalette(),
	};

	$('tab-menu').onclick = openTabActions;
	$('tab-menu').oncontextmenu = (event) => {
		event.preventDefault();
		openTabActions();
	};

	const strip = document.querySelector('.strip');
	if (strip) {
		strip.addEventListener('contextmenu', (event) => {
			if (!(event instanceof MouseEvent)) return;
			if (event.target instanceof Element && event.target.closest('.tab, button')) return;
			const vertical = storage.layout === 'Vertical';
			showContextMenu(
				strip,
				event,
				menuSections<ContextMenuEntry>(
					[
						{ label: 'New tab', icon: 'plus', action: () => newTab() },
						{
							label: 'New private tab',
							icon: 'eye-off',
							action: () => newPrivateTab(),
						},
						reopenEntry(),
					],
					[
						isSplitViewActive()
							? {
									label: 'Exit split view',
									icon: 'split',
									action: () => void exitSplitView(),
								}
							: {
									label: 'Open in split view',
									icon: 'split',
									action: () => void toggleSplitView(),
								},
						{
							label: 'Sleep background tabs',
							icon: 'moon',
							disabled: !canSleepBackgroundTabs(),
							action: sleepBackgroundTabs,
						},
						{ label: 'Reload all tabs', icon: 'refresh', action: reloadAllTabs },
					],
					[
						{
							label: vertical ? 'Use horizontal tabs' : 'Use vertical tabs',
							icon: vertical ? 'up' : 'right',
							action: layout,
						},
						{ label: 'Search tabs', icon: 'search', action: () => openTabActions() },
						paletteEntry,
						{
							label: 'Tab settings',
							icon: 'settings',
							action: () => openInternal('settings'),
						},
					],
				),
			);
		});
	}

	$('new-tab').addEventListener('contextmenu', (event) => {
		const reopen = recentlyClosedItems().slice(0, 5);
		const shorten = (text: string) => (text.length > 32 ? `${text.slice(0, 31)}...` : text);
		showContextMenu(
			$('new-tab'),
			event,
			menuSections<ContextMenuEntry>(
				[
					{ label: 'New tab', icon: 'plus', action: () => newTab() },
					{ label: 'New private tab', icon: 'eye-off', action: () => newPrivateTab() },
					{ label: 'New tab in split view', icon: 'split', action: newTabInSplit },
				],
				[
					...tabGroupList().map((group) => ({
						label: `New tab in ${shorten(group.name)}`,
						icon: 'folder',
						action: () => newTabInGroup(group.id),
					})),
					{ label: 'New tab in new group...', icon: 'folder', action: newTabInNewGroup },
				],
				reopen.map((item) => ({
					label: `Reopen ${shorten(item.title || item.url || 'New Tab')}`,
					icon: 'restore',
					action: item.restore,
				})),
				[paletteEntry],
			),
		);
	});

	setTabMenuExtras(({ url, title, active, icon: image }) => {
		const entries: ContextMenuEntry[] = [];
		const web = /^https?:\/\//i.test(url);
		if (web) {
			const saved = list('bookmarks').some((page) => page.url === url);
			entries.push({
				label: saved ? 'Remove bookmark' : 'Bookmark tab',
				icon: 'star',
				action: () => toggleBookmark({ url, title }, image),
			});
		}
		if (active && (readerModeOpen() || readerModeAvailable())) {
			entries.push({
				label: readerModeOpen() ? 'Exit reader mode' : 'Reader mode',
				icon: 'book-open',
				action: toggleReaderMode,
			});
		}
		if (active && web) {
			entries.push({
				label: 'Site settings',
				icon: 'sliders',
				action: () => setTimeout(() => $('site-settings').click()),
			});
		}
		return entries;
	});
}
