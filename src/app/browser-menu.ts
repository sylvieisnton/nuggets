import {
	activeTabUrl,
	exitSplitView,
	isSplitViewActive,
	newPrivateTab,
	newTab,
	openInternal,
	reloadAllTabs,
	resetZoom,
	restoreTab,
	toggleSplitView,
	zoomIn,
	zoomOut,
} from '../browser/browser';
import type { FindBarController } from '../browser/find-bar';
import { openPalette } from '../browser/palette';
import {
	pictureInPictureAvailable,
	pictureInPictureOpen,
	togglePictureInPicture,
} from '../browser/picture-in-picture';
import { readerModeAvailable, readerModeOpen, toggleReaderMode } from '../browser/reader-overlay';
import type { StartDialogController } from '../new-tab/start-dialog';
import { routes, type Route } from '../pages/routes';
import { copyText } from '../shared/clipboard';
import { menuSections } from '../shared/context-menu';
import { showPopup, type PopupAction } from '../shared/popup-menu';
import { storage } from '../shared/storage';
import { $ } from './dom';

function pageAction(route: Route): PopupAction {
	const { title, icon } = routes[route];
	return { label: title, icon, action: () => openInternal(route) };
}

type BrowserMenuOptions = {
	dialogController: StartDialogController;
	toggleBar: () => void;
	getFindBar: () => FindBarController;
};

export function initBrowserMenu(options: BrowserMenuOptions) {
	const { dialogController, toggleBar, getFindBar } = options;
	$('browser-menu').addEventListener('click', () => {
		const url = activeTabUrl();
		const tabActions: PopupAction[] = [
			{ label: 'New tab', icon: 'plus', action: () => newTab() },
			{ label: 'New private tab', icon: 'eye-off', action: () => newPrivateTab() },
			{ label: 'Reopen closed tab', icon: 'restore', action: restoreTab },
		];
		const viewActions: PopupAction[] = [
			isSplitViewActive()
				? { label: 'Exit split view', icon: 'split', action: () => exitSplitView() }
				: { label: 'Open in split view', icon: 'split', action: () => toggleSplitView() },
			{
				label: 'Command palette',
				icon: 'search',
				action: () => {
					$('browser-menu').focus();
					openPalette();
				},
			},
		];
		const pages: PopupAction[] = [
			pageAction('history'),
			pageAction('bookmarks'),
			{
				label: storage.bar === 'on' ? 'Hide bookmarks bar' : 'Show bookmarks bar',
				icon: 'star',
				action: toggleBar,
			},
			pageAction('settings'),
		];
		const pageActions: PopupAction[] = [
			{ label: 'Find in page', icon: 'search', action: () => getFindBar().open() },
			{ label: 'Full screen', icon: 'expand', action: () => $('fullscreen').click() },
			{ label: 'Zoom in', icon: 'zoom-in', action: zoomIn },
			{ label: 'Zoom out', icon: 'zoom-out', action: zoomOut },
			{ label: 'Reset zoom', icon: 'rotate-ccw', action: resetZoom },
		];
		if (readerModeAvailable()) {
			pageActions.push({
				label: readerModeOpen() ? 'Exit reader mode' : 'Reader mode',
				icon: 'book-open',
				action: toggleReaderMode,
			});
		}
		if (pictureInPictureAvailable()) {
			pageActions.push({
				label: pictureInPictureOpen() ? 'Exit picture-in-picture' : 'Picture-in-picture',
				icon: 'external',
				action: () => void togglePictureInPicture(),
			});
		}
		if (url) {
			pageActions.push({
				label: 'Copy current URL',
				icon: 'copy',
				action: () => void copyText(url),
			});
		}
		const other: PopupAction[] = [
			{ label: 'Reload all tabs', icon: 'refresh', action: reloadAllTabs },
			{
				label: 'Keyboard shortcuts',
				icon: 'keyboard',
				action: dialogController.openShortcutHelp,
			},
		];
		const actions = menuSections<PopupAction>(
			tabActions,
			viewActions,
			pages,
			pageActions,
			other,
		);
		showPopup($('browser-menu'), actions);
	});
}
