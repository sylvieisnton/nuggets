import {
	closeActiveTab,
	cycleTab,
	newPrivateTab,
	newTab,
	openInternal,
	reload,
	resetZoom,
	restoreTab,
	selectTabNumber,
	toggleSplitView,
	zoomIn,
	zoomOut,
} from '../browser/browser';
import type { FindBarController } from '../browser/find-bar';
import {
	isEditableTarget,
	isMacPlatform,
	shortcutFor,
	shortcutTabNumber,
} from '../browser/keyboard';
import { openPalette } from '../browser/palette';
import { dismissContextMenu } from '../shared/context-menu';
import { closeTabMenu } from '../tabs/menu';
import { openTabSearch } from '../tabs/search';
import { $ } from './dom';

type KeyboardShortcutsOptions = {
	toggleBar: () => void;
	getFindBar: () => FindBarController;
};

export function initKeyboardShortcuts(options: KeyboardShortcutsOptions) {
	const { toggleBar, getFindBar } = options;
	document.addEventListener('keydown', (e) => {
		if (e.isComposing || e.key === 'Process') return;
		const action = shortcutFor(e);
		if (!action) return;
		const modalDialogs = document.querySelectorAll('dialog:modal');
		if (modalDialogs.length) {
			const ownTabSearch =
				action === 'tab-search' &&
				Array.from(modalDialogs).every((item) => item.classList.contains('tab-search'));
			const ownPalette =
				action === 'palette' &&
				Array.from(modalDialogs).every((item) => item.classList.contains('palette'));
			if (!ownTabSearch && !ownPalette) return;
		}
		if (e.altKey && isMacPlatform() && isEditableTarget(e.target)) return;
		e.preventDefault();
		if (e.repeat) return;
		const tabNumber = shortcutTabNumber(action);
		switch (action) {
			case 'new-tab':
				newTab();
				break;
			case 'new-private-tab':
				newPrivateTab();
				break;
			case 'split-view':
				toggleSplitView();
				break;
			case 'close-tab':
				closeActiveTab();
				break;
			case 'reopen-tab':
				restoreTab();
				break;
			case 'next-tab':
				cycleTab(1);
				break;
			case 'previous-tab':
				cycleTab(-1);
				break;
			case 'focus-address': {
				const addressInput = $('address') as HTMLInputElement;
				addressInput.focus();
				addressInput.select();
				break;
			}
			case 'reload-tab':
				reload();
				break;
			case 'bookmark-page':
				$('star').click();
				break;
			case 'history':
				openInternal('history');
				break;
			case 'toggle-bookmarks-bar':
				toggleBar();
				break;
			case 'bookmarks':
				openInternal('bookmarks');
				break;
			case 'tab-search':
				dismissContextMenu();
				closeTabMenu();
				openTabSearch();
				break;
			case 'palette':
				dismissContextMenu();
				closeTabMenu();
				openPalette();
				break;
			case 'find':
				getFindBar().open();
				break;
			case 'zoom-in':
				zoomIn();
				break;
			case 'zoom-out':
				zoomOut();
				break;
			case 'zoom-reset':
				resetZoom();
				break;
			default:
				if (tabNumber === undefined) return;
				selectTabNumber(tabNumber);
		}
	});
}
