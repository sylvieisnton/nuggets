import './browser/shell-mount';
import './styles/_style-base.scss';
import './styles/_style-chrome.scss';
import { customEnginesKey, refreshEngines } from './browser/address';
import './new-tab/_start-home.scss';
import './new-tab/_start-customize.scss';
import './styles/controls.scss';
import './styles/features.scss';
import {
	applyActiveZoom,
	currentPage,
	initBrowser,
	navigate,
	newTab,
	openInternal,
	reloadAllTabs,
	tabSearchItems,
} from './browser/browser';
import { initCustomizeSidebar } from './appearance/customize-sidebar';
import { listenForDownloads } from './library/downloads';
import { playGameInView, playPendingGameLaunch, queueGameLaunch } from './games/games-page';
import { gamesCacheKey } from './games/loader';
import { icon } from './shared/icons';
import { gamesSidebarKey, pageSidebarKey } from './pages/sidebar';
import { createLibrary } from './app/library';
import { syncPageSidebar } from './pages/pages';
import { internalRoute, isInternalUrl, routes } from './pages/routes';
import { storage } from './shared/storage';
import { initPalette } from './browser/palette';
import type { CompactGame } from './games/types';
import { initTabSearch } from './tabs/search';
import { subscribeThemeScheme } from './appearance/theme-mode';
import { initializeAdblock, subscribeAdblock } from './adblock';
import { syncAdblockButton, toggleAdblockPopup } from './adblock/adblock-popup';
import { initReaderMode } from './browser/reader-overlay';
import { initSiteSettingsPopup } from './settings/site-settings-popup';
import { activeTabIsPrivate } from './tabs/private';
import { initTabRailResize } from './tabs/rail';
import { initCloak } from './settings/cloak';
import { initLeaveGuard } from './settings/leave-guard';
import { setControlLabel } from './shared/utils';
import { mountToast, notice } from './shared/toast';
import { initPopupMenus } from './shared/popup-menu';
import { mountStartDialog } from './new-tab/start-dialog';
import { mountShortcuts, refreshShortcutIcons, refreshShortcuts } from './new-tab/start-shortcuts';
import { initAutocomplete } from './browser/suggestions';
import { initFindBar, type FindBarController } from './browser/find-bar';
import { mountClock } from './new-tab/clock';
import { $ } from './app/dom';
import { bindEnginePicker, renderEngine } from './app/engine';
import { createInternalPages } from './app/internal-pages';
import { createLayout } from './app/layout';
import { initBrowserMenu } from './app/browser-menu';
import { initKeyboardShortcuts } from './app/keyboard-shortcuts';
import { registerCorePaletteActions } from './app/palette-actions';
import { bindTabMenus } from './app/tab-menus';
import { settingName } from './shared/storage-key';
import { startTextScramble } from './shared/text-scramble';

const dialog = document.querySelector('dialog')! as HTMLDialogElement;
startTextScramble();
mountToast($('toast'));
const dialogController = mountStartDialog(dialog, { refreshEngine: renderEngine });
window.addEventListener('notice', (e) => notice((e as CustomEvent).detail));
initPopupMenus();
for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) {
	el.innerHTML = icon(el.dataset.icon!);
	if (el.title) setControlLabel(el, el.title);
}

bindEnginePicker(dialogController);

function synchronize() {
	library.syncStar();
	syncAdblockButton(adblockButton);
	layout.apply();
	library.refreshBar();
	const container = internal.activeInternalHost();
	if (container) syncPageSidebar(container);
}

const internal = createInternalPages({ synchronize });
const layout = createLayout({
	refreshBar: () => library.refreshBar(),
	refreshPage: (force, focusOnly) => internal.refreshPage(force, focusOnly),
});
const library = createLibrary({
	synchronize,
	refreshPage: (force, focusOnly) => internal.refreshPage(force, focusOnly),
	activeInternalHost: internal.activeInternalHost,
	activePageResults: internal.activePageResults,
	setBarVisible: (visible) => layout.setBarVisible(visible),
});

library.bindStar();
const adblockButton = $('adblock');
adblockButton.onclick = () => toggleAdblockPopup(adblockButton);
subscribeAdblock(() => syncAdblockButton(adblockButton));

const customizeSidebar = initCustomizeSidebar({
	elements: {
		button: $('customize'),
		panel: $('customize-sidebar'),
		content: $('customize-sidebar-content'),
		closeButton: $('customize-sidebar-close'),
	},
	changed: synchronize,
});

library.bindFaviconEvents();
library.bindVisit();
library.bindPageTitle();
window.addEventListener('pagechange', (event) => {
	library.syncStar();
	syncAdblockButton(adblockButton);
	library.syncPageTitle();
	customizeSidebar.close({ restoreFocus: false });
	const { url } = currentPage();
	const route = internalRoute(url);
	$('navigation').querySelector('span')!.innerHTML = icon(
		route ? routes[route].icon : isInternalUrl(url) ? 'info' : url ? 'globe' : 'search',
	);
	const detail = (event as CustomEvent<{ reload?: boolean; focus?: boolean }>).detail;
	internal.refreshPage(Boolean(detail?.reload), Boolean(detail?.focus));
	applyActiveZoom();
	layout.revealActiveTab();
});
library.bindNavigationButtons();
layout.bindDesktopTabs();
$('settings').onclick = () => openInternal('settings');

let findBar: FindBarController;
initBrowserMenu({
	dialogController,
	toggleBar: layout.toggleBar,
	getFindBar: () => findBar,
});
initKeyboardShortcuts({
	toggleBar: layout.toggleBar,
	getFindBar: () => findBar,
});
layout.bindTabRail();
bindTabMenus({
	layout: layout.layout,
	toggleBookmark: library.toggleBookmark,
});

$('fullscreen').onclick = async () => {
	try {
		if (document.fullscreenElement) await document.exitFullscreen();
		else await document.documentElement.requestFullscreen();
	} catch {
		notice('Fullscreen is unavailable in this window.');
	}
};
const address = $('address') as HTMLInputElement;
address.onfocus = () => address.select();

mountClock(document.querySelector('time')!);
new ResizeObserver(() => layout.revealActiveTab()).observe(
	document.querySelector('body > header')!,
);
window.addEventListener('storage', (event) => {
	const key = event.key === null ? null : settingName(event.key);
	if (key === 'siteIcons') return refreshShortcutIcons();
	if (key === gamesCacheKey) return;
	if (key === customEnginesKey) refreshEngines();
	if (key === pageSidebarKey || key === gamesSidebarKey) {
		const container = internal.activeInternalHost();
		if (container) syncPageSidebar(container);
		return;
	}
	synchronize();
	const route = internalRoute(currentPage().url);
	if (route === 'games') {
		const container = internal.activeInternalHost();
		if (container) syncPageSidebar(container);
	} else if (route !== 'customize') internal.refreshPage();
	refreshShortcuts();
});
window.addEventListener('downloadchange', (event) => {
	if ((event as CustomEvent).detail === 'added' && storage.downloadNotify !== 'off')
		notice('Download saved');
	if (internalRoute(currentPage().url) === 'downloads') internal.refreshPage();
});
new MutationObserver(() => internal.pruneInternalHosts()).observe($('tabs'), { childList: true });
listenForDownloads();
void initializeAdblock();
initTabSearch(tabSearchItems);
initReaderMode();
initSiteSettingsPopup();
internal.bindFocus();
registerCorePaletteActions({
	layout: layout.layout,
	toggleBar: layout.toggleBar,
	dialogController,
	getFindBar: () => findBar,
});
function playGame(game: CompactGame, isPrivate = activeTabIsPrivate()): void {
	const request = {
		id: game.id,
		title: game.name,
		url: game.url,
		image: game.image,
		source: game.source,
		tags: game.tags,
		private: isPrivate,
	};
	const results = internal.activePageResults();
	if (
		results &&
		internalRoute(currentPage().url) === 'games' &&
		playGameInView(results, request)
	) {
		return;
	}
	queueGameLaunch(request);
	openInternal('games', { private: isPrivate });
	const nextResults = internal.activePageResults();
	if (nextResults && internalRoute(currentPage().url) === 'games') {
		playPendingGameLaunch(nextResults);
	}
}

initPalette({
	navigate,
	openInternal,
	playGame,
	isPrivate: activeTabIsPrivate,
	tabs: tabSearchItems,
	changed: () => {
		synchronize();
		const route = internalRoute(currentPage().url);
		if (route === 'settings' || route === 'customize') internal.refreshPage();
	},
	notice,
});
synchronize();
mountShortcuts($('shortcuts'), {
	navigate,
	newTab: (url) => newTab(url, { private: activeTabIsPrivate() }),
	edit: dialogController.editShortcut,
	notice,
});
refreshShortcuts();
initTabRailResize(() => layout.apply());
findBar = initFindBar();
initCloak();
initLeaveGuard();
window.addEventListener('sitedatacleared', () => reloadAllTabs());
initBrowser();
initAutocomplete({ navigate, tabs: tabSearchItems, playGame: (game) => playGame(game) });
subscribeThemeScheme(() => synchronize());
layout.releaseLayoutTransitionLock();
