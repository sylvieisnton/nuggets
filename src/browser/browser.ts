import { icon } from '../shared/icons';
import { privateTabNotice } from '../tabs/private';
import { mountPrivateNotice, mountTabStrip } from './browser-view';
import { collectUI } from './core/dom';
import { goHome, navigate, reload, settleDownload, step } from './core/navigation';
import { restoreSession } from './core/restore';
import { focusSplitTab } from './core/selection';
import { sleepIdleTabs } from './core/sleep';
import { initSplitLayout } from './core/split-layout';
import { browserState, sleepSweepInterval, type BrowserUI } from './core/state';
import { createTabStripSource } from './core/tab-strip';
import { newTab } from './core/tabs';
import '../tabs/drag.scss';
import '../tabs/state.scss';
import '../tabs/private.scss';
import '../tabs/groups.scss';
import '../tabs/_split-view.scss';
import '../tabs/_split-tabs.scss';

export type { VisibleTab } from './core/state';
export { currentPage } from './core/dom';
export { isSplitViewActive, visibleTabs } from './core/splits';
export {
	focusTabElement,
	selectTabByIndex,
	selectTabNumber,
	cycleTab,
	activeTabUrl,
	tabSearchItems,
} from './core/selection';
export { setActiveMuted, activeTabMuted } from './core/render';
export { navigate, reload, openInternal, reloadAllTabs } from './core/navigation';
export { exitSplitView, toggleSplitView } from './core/split-actions';
export {
	activeTabMove,
	newTabInSplit,
	newTab,
	newPrivateTab,
	recentlyClosedItems,
	restoreTab,
	closeActiveTab,
	type RecentlyClosedItem,
} from './core/tabs';
export { type TabMenuTarget, setTabMenuExtras } from './core/tab-menu';
export { canSleepBackgroundTabs, sleepBackgroundTabs } from './core/sleep';
export { tabGroupList, newTabInGroup, newTabInNewGroup } from './core/groups';
export { type ActiveFindTarget, activeFindTarget, activeFindRoot } from './core/find';
export {
	internalZoomTarget,
	applyActiveZoom,
	currentZoom,
	setActiveZoom,
	zoomIn,
	zoomOut,
	resetZoom,
} from './core/zoom';
import { notify } from '../shared/utils';

export function initBrowser() {
	if (browserState.ui) return;
	const elements = collectUI();
	const missing = Object.entries(elements)
		.filter(([, node]) => !node)
		.map(([name]) => name);
	if (missing.length) {
		notify(`Could not initialize the browser: missing ${missing.join(', ')}.`);
		return;
	}
	const controls = elements as BrowserUI;
	browserState.ui = controls;
	const header = document.querySelector<HTMLElement>('body > header');
	if (header) {
		mountPrivateNotice(header, privateTabNotice, () => browserState.active?.private === true);
	}
	controls.tabs.setAttribute('role', 'tablist');
	mountTabStrip(controls.tabs, createTabStripSource());
	if (!controls.newTab.innerHTML.trim()) controls.newTab.innerHTML = icon('plus');
	if (!controls.newTab.hasAttribute('aria-label'))
		controls.newTab.setAttribute('aria-label', 'New tab');
	controls.newTab.addEventListener('click', () => newTab());
	controls.back.addEventListener('click', () => step('back'));
	controls.forward.addEventListener('click', () => step('forward'));
	controls.reload.addEventListener('click', reload);
	controls.home.addEventListener('click', goHome);
	controls.navigation.addEventListener('submit', (event) => {
		event.preventDefault();
		navigate(controls.address.value);
		controls.address.blur();
	});
	controls.search.addEventListener('submit', (event) => {
		event.preventDefault();
		if (!controls.query.value.trim()) return;
		navigate(controls.query.value);
		controls.query.value = '';
	});
	window.addEventListener('download', (event) => {
		const download = (event as CustomEvent<{ url?: unknown }>).detail;
		if (typeof download?.url === 'string') settleDownload(download.url);
	});
	initSplitLayout(focusSplitTab);
	restoreSession();
	window.setInterval(sleepIdleTabs, sleepSweepInterval);
}
