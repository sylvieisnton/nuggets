import { applyRoundedCorners } from '../appearance/appearance';
import {
	applyBackground,
	internalBackgroundProperty,
	startBackgroundProperty,
} from '../appearance/theme-background';
import { applyActiveTheme } from '../appearance/themes';
import { wallpaperStyle } from '../appearance/wallpaper';
import { currentPage, openInternal } from '../browser/browser';
import { internalRoute } from '../pages/routes';
import { applyCloak } from '../settings/cloak';
import { icon } from '../shared/icons';
import { setControlLabel } from '../shared/utils';
import { storage } from '../shared/storage';
import { cancelTabSlides } from '../tabs/drag';
import { animateSlide } from '../tabs/motion';
import { applyCompactTabs } from '../tabs/preferences';
import { applyTabRailWidth, isTabRailCollapsed, setTabRailCollapsed } from '../tabs/rail';
import { $ } from './dom';
import { renderEngine } from './engine';

const desktopTabs = matchMedia('(hover: hover) and (pointer: fine)');

type LayoutOptions = {
	refreshBar: () => void;
	refreshPage: (force?: boolean, focusOnly?: boolean) => void;
};

type Layout = {
	apply: () => void;
	revealActiveTab: () => void;
	syncTabLayout: (animate?: boolean, before?: DOMRect) => void;
	releaseLayoutTransitionLock: () => void;
	layout: () => void;
	setBarVisible: (visible: boolean) => void;
	toggleBar: () => void;
	bindDesktopTabs: () => void;
	bindTabRail: () => void;
};

export function createLayout(options: LayoutOptions): Layout {
	const { refreshBar, refreshPage } = options;
	let tabMenuPlacement: 'strip' | 'toolbar' | undefined;

	function revealActiveTab() {
		document
			.querySelector('.tab.active')
			?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}
	function syncTabLayout(animate = false, before?: DOMRect) {
		const vertical = storage.layout === 'Vertical';
		const desktop = desktopTabs.matches;
		const verticalDesktop = desktop && vertical;
		$('tabs').setAttribute('aria-orientation', verticalDesktop ? 'vertical' : 'horizontal');
		const tabMenu = $('tab-menu');
		const target = document.querySelector(verticalDesktop ? 'body > header > nav' : '.strip')!;
		const placement = verticalDesktop ? 'toolbar' : 'strip';
		const from =
			before ??
			(animate && tabMenuPlacement && tabMenuPlacement !== placement
				? tabMenu.getBoundingClientRect()
				: undefined);
		if (tabMenu.parentElement !== target) target.prepend(tabMenu);
		if (from) animateSlide(tabMenu, from);
		tabMenuPlacement = placement;
		const collapsed = isTabRailCollapsed();
		const rail = $('tab-rail');
		rail.innerHTML = icon(collapsed ? 'right' : 'left');
		setControlLabel(rail, collapsed ? 'Expand tab sidebar' : 'Collapse tab sidebar');
	}
	function apply() {
		const start = $('start');
		const internal = $('internal');
		const style = wallpaperStyle();
		applyActiveTheme(style);
		start.dataset.theme = style.name;
		start.dataset.shadow = style.textShadow ? 'on' : 'off';
		start.dataset.tone = style.light ? 'light' : 'dark';
		applyBackground(start, style, startBackgroundProperty);
		start.style.setProperty('--start-ink', style.ink);
		start.style.setProperty('--start-muted', style.muted);
		internal.dataset.shadow = style.image && style.textShadow ? 'on' : 'off';
		internal.dataset.tone = style.light ? 'light' : 'dark';
		applyBackground(internal, style, internalBackgroundProperty);
		$('shortcuts').hidden = storage.tiles === 'off';
		document.querySelector('time')!.hidden = storage.clock === 'off';
		document.body.classList.toggle('reduce-motion', storage.motion === 'off');
		const vertical = storage.layout === 'Vertical';
		const layoutChanged = document.body.classList.contains('vertical') !== vertical;
		const animateLayout = layoutChanged && tabMenuPlacement !== undefined;
		const tabMenuBefore = animateLayout ? $('tab-menu').getBoundingClientRect() : undefined;
		if (layoutChanged) {
			document.body.classList.add('preload');
			releaseLayoutTransitionLock();
			cancelTabSlides();
			document.body.classList.toggle('vertical', vertical);
		}
		document.body.classList.toggle('tabs-collapsed', vertical && isTabRailCollapsed());
		applyCompactTabs();
		applyRoundedCorners();
		applyTabRailWidth();
		if (layoutChanged) revealActiveTab();
		syncTabLayout(animateLayout, tabMenuBefore);
		renderEngine();
		applyCloak();
	}
	function toggleBar() {
		setBarVisible(storage.bar !== 'on');
	}
	function setBarVisible(visible: boolean) {
		storage.bar = visible ? 'on' : 'off';
		refreshBar();
		if (internalRoute(currentPage().url) === 'settings') refreshPage();
	}
	function releaseLayoutTransitionLock() {
		requestAnimationFrame(() => {
			requestAnimationFrame(() => document.body.classList.remove('preload'));
		});
	}
	function layout() {
		if (!desktopTabs.matches) return openInternal('settings');
		storage.layout = storage.layout === 'Vertical' ? 'Horizontal' : 'Vertical';
		apply();
		if (internalRoute(currentPage().url) === 'settings') refreshPage();
	}

	function bindDesktopTabs() {
		desktopTabs.addEventListener('change', () => syncTabLayout(true));
	}
	function bindTabRail() {
		$('tab-rail').onclick = () => {
			setTabRailCollapsed(!isTabRailCollapsed());
			apply();
		};
	}

	return {
		apply,
		revealActiveTab,
		syncTabLayout,
		releaseLayoutTransitionLock,
		layout,
		setBarVisible,
		toggleBar,
		bindDesktopTabs,
		bindTabRail,
	};
}
