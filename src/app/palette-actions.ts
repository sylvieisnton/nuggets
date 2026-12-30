import {
	activeTabUrl,
	closeActiveTab,
	exitSplitView,
	isSplitViewActive,
	newPrivateTab,
	newTab,
	reload,
	reloadAllTabs,
	resetZoom,
	restoreTab,
	toggleSplitView,
	zoomIn,
	zoomOut,
} from '../browser/browser';
import type { FindBarController } from '../browser/find-bar';
import { registerPaletteAction } from '../browser/palette';
import { pictureInPictureAvailable, togglePictureInPicture } from '../browser/picture-in-picture';
import type { StartDialogController } from '../new-tab/start-dialog';
import { canOpenAboutBlank, openInAboutBlank } from '../settings/cloak/about-blank';
import { copyText } from '../shared/clipboard';
import { $ } from './dom';

type PaletteActionsOptions = {
	layout: () => void;
	toggleBar: () => void;
	dialogController: StartDialogController;
	getFindBar: () => FindBarController;
};

export function registerCorePaletteActions(options: PaletteActionsOptions) {
	const { layout, toggleBar, dialogController, getFindBar } = options;
	registerPaletteAction({
		id: 'new-tab',
		title: 'New tab',
		keywords: ['create', 'open', 'add'],
		icon: 'plus',
		run: () => newTab(),
	});
	registerPaletteAction({
		id: 'new-private-tab',
		title: 'New private tab',
		keywords: ['private', 'incognito', 'anonymous', 'secret', 'create', 'open'],
		icon: 'eye-off',
		run: () => newPrivateTab(),
	});
	registerPaletteAction({
		id: 'open-split-view',
		title: 'Open in split view',
		keywords: ['split', 'side by side', 'panes', 'compare', 'dual', 'tile'],
		icon: 'split',
		available: () => !isSplitViewActive(),
		run: () => {
			toggleSplitView();
		},
	});
	registerPaletteAction({
		id: 'exit-split-view',
		title: 'Exit split view',
		keywords: ['split', 'unsplit', 'close pane', 'single view'],
		icon: 'split',
		available: () => isSplitViewActive(),
		run: () => {
			exitSplitView();
		},
	});
	registerPaletteAction({
		id: 'close-tab',
		title: 'Close tab',
		keywords: ['close', 'remove', 'current'],
		icon: 'x',
		run: closeActiveTab,
	});
	registerPaletteAction({
		id: 'reopen-tab',
		title: 'Reopen closed tab',
		keywords: ['reopen', 'restore', 'undo', 'closed'],
		icon: 'restore',
		run: restoreTab,
	});
	registerPaletteAction({
		id: 'reload-tab',
		title: 'Reload tab',
		keywords: ['refresh', 'current page'],
		icon: 'reload',
		run: reload,
	});
	registerPaletteAction({
		id: 'reload-all-tabs',
		title: 'Reload all tabs',
		keywords: ['refresh', 'every tab'],
		icon: 'refresh',
		run: reloadAllTabs,
	});
	registerPaletteAction({
		id: 'toggle-vertical-tabs',
		title: 'Toggle vertical tabs',
		keywords: ['layout', 'sidebar', 'horizontal', 'tabs'],
		icon: 'sidebar',
		run: layout,
	});
	registerPaletteAction({
		id: 'toggle-bookmarks-bar',
		title: 'Toggle bookmarks bar',
		keywords: ['show', 'hide', 'bar', 'bookmarks'],
		icon: 'star',
		run: toggleBar,
	});
	registerPaletteAction({
		id: 'find-in-page',
		title: 'Find in page',
		keywords: ['search', 'text', 'page', 'find'],
		icon: 'search',
		run: () => getFindBar().open(),
	});
	registerPaletteAction({
		id: 'zoom-in',
		title: 'Zoom in',
		keywords: ['bigger', 'magnify', 'increase'],
		icon: 'zoom-in',
		run: zoomIn,
	});
	registerPaletteAction({
		id: 'zoom-out',
		title: 'Zoom out',
		keywords: ['smaller', 'magnify', 'decrease'],
		icon: 'zoom-out',
		run: zoomOut,
	});
	registerPaletteAction({
		id: 'zoom-reset',
		title: 'Reset zoom',
		keywords: ['actual size', '100%', 'default'],
		icon: 'rotate-ccw',
		run: resetZoom,
	});
	registerPaletteAction({
		id: 'copy-url',
		title: 'Copy current URL',
		keywords: ['link', 'address', 'copy'],
		icon: 'copy',
		available: () => Boolean(activeTabUrl()),
		run: () => void copyText(activeTabUrl()),
	});
	registerPaletteAction({
		id: 'toggle-fullscreen',
		title: 'Toggle full screen',
		keywords: ['fullscreen', 'expand', 'maximize'],
		icon: 'expand',
		run: () => $('fullscreen').click(),
	});
	registerPaletteAction({
		id: 'picture-in-picture',
		title: 'Picture-in-picture',
		keywords: ['pip', 'video', 'float', 'mini player', 'popout'],
		icon: 'external',
		available: pictureInPictureAvailable,
		run: () => void togglePictureInPicture(),
	});
	registerPaletteAction({
		id: 'about-blank',
		title: 'Open in about:blank',
		keywords: ['cloak', 'hide', 'disguise', 'stealth', 'blank'],
		icon: 'eye-off',
		available: canOpenAboutBlank,
		run: () => void openInAboutBlank(),
	});
	registerPaletteAction({
		id: 'keyboard-shortcuts',
		title: 'Keyboard shortcuts',
		keywords: ['keys', 'help', 'shortcuts'],
		icon: 'keyboard',
		run: () => dialogController.openShortcutHelp(),
	});
}
