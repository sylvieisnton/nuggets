import { flush } from 'solid-js';
import { activeTabIsPrivate } from '../tabs/private';
import type { GameCard } from './card';
import {
	getPlaytimeSeconds,
	hiddenGameFor,
	normalizePreferenceUrl,
	toggleGameFavorite,
	unhideGame,
} from './preferences';
import { createGamepadController } from './gamepad';
import { disposeGameDialogs, openClearPlaytimeDialog, openSavesDialog } from './games-dialogs';
import { mountGamesView } from './games-view';
import type { GamePreviewHandle, GamesController } from './ui/controller-types';
import { createGameActions } from './ui/game-actions';
import { createGamepadNavigation } from './ui/gamepad-navigation';
import { createVirtualGrid } from './ui/grid';
import { createGameLibrary } from './ui/library';
import { createGamesSignals, createGamesState } from './ui/state';

export type { GameEntry } from './types';
export type { GameCard } from './card';
export { hiddenCategoryId } from './categories';
export { collectionCategoryPrefix, gameCaptionParts } from './card';
export type {
	CategoryEntry,
	GameJumpItem,
	GamePreviewHandle,
	GamesController,
	GamesViewState,
} from './ui/controller-types';
export {
	collectionCategoryId,
	favoritesCategoryId,
	filterGames,
	gameCategories,
	jumpBackInGames,
	maxJumpBackInGames,
	mostPlayedCategoryId,
	recentCategoryId,
	visibleCategories,
	type GameFilterOptions,
} from './ui/filtering';
export {
	gamepadControlFor,
	gamepadFocusableSelector,
	isGamepadCandidate,
} from './ui/gamepad-targets';
export { mapGame } from './ui/map-game';
import { notify } from '../shared/utils';

export function createGamesUI(
	container: HTMLElement,
	{
		onLaunch,
		onNewTab,
		onRefresh,
		onCategoryChange,
		onClosePlayer,
		isPrivate = activeTabIsPrivate,
	}: {
		onLaunch: (game: GameCard) => void;
		onNewTab?: (url: string) => void;
		onRefresh?: () => void;
		onCategoryChange?: (category: string) => void;
		onClosePlayer?: () => void;
		isPrivate?: () => boolean;
	},
) {
	const state = createGamesState();
	const signals = createGamesSignals(state);
	let previousFocus: HTMLElement | undefined;
	let panelVisible = true;
	let started = false;
	let disposeView: (() => void) | undefined;
	let resizeObserver: ResizeObserver | undefined;
	let gamepad: ReturnType<typeof createGamepadController> | undefined;

	const previewHandles = new Map<Element, GamePreviewHandle>();
	const previewObserver = new IntersectionObserver(
		(entries) => {
			for (const { target, intersectionRatio } of entries) {
				previewHandles.get(target)?.setVisible(intersectionRatio > 0 && panelVisible);
			}
		},
		{ threshold: 0.001 },
	);
	const gamepadInput = new AbortController();
	const scrollInput = new AbortController();

	const { render, scheduleRender, activate, attachScrollListeners } = createVirtualGrid(
		state,
		signals,
	);
	const library = createGameLibrary(state, signals, { activate, onCategoryChange });
	const {
		setActiveCategory,
		syncPreferenceState,
		updateFilteredGames,
		renderJumpBackIn,
		renderCategories,
		getState,
	} = library;
	const { launch, openCollections, openGameMenu, openCategoryMenu } = createGameActions(state, {
		syncPreferenceState,
		onLaunch,
		onNewTab,
		isPrivate,
	});
	const { clearGamepadFocus, handleGamepadAction } = createGamepadNavigation(state, {
		render,
		library,
	});

	function start() {
		if (started) return;
		started = true;
		const { panel, grid } = state;
		if (!panel || !grid) return;
		panel.addEventListener('pointerdown', clearGamepadFocus, {
			capture: true,
			signal: gamepadInput.signal,
		});
		panel.addEventListener('keydown', clearGamepadFocus, { signal: gamepadInput.signal });
		gamepad = createGamepadController({
			isVisible: () => panelVisible || state.playerOpen,
			isPlayerOpen: () => state.playerOpen,
			onAction: handleGamepadAction,
			onClosePlayer: () => onClosePlayer?.(),
		});
		gamepad.start();
		attachScrollListeners(grid, scrollInput.signal);
		window.addEventListener('resize', scheduleRender);
		resizeObserver = new ResizeObserver(scheduleRender);
		resizeObserver.observe(grid);
		renderCategories();
		flush();
	}

	function setVisible(visible: boolean) {
		if (visible === panelVisible) return;
		if (!visible) {
			for (const handle of previewHandles.values()) handle.setVisible(false);
			state.pendingScroll = getState().scrollTop;
			const focused = document.activeElement;
			if (focused instanceof HTMLElement && state.panel?.contains(focused))
				previousFocus = focused;
			clearGamepadFocus();
		}
		panelVisible = visible;
		signals.setPanelHidden(!visible);
		if (visible) {
			flush();
			syncPreferenceState();
			for (const preview of previewHandles.keys()) {
				previewObserver.unobserve(preview);
				previewObserver.observe(preview);
			}
			(previousFocus?.isConnected ? previousFocus : state.grid)?.focus({
				preventScroll: true,
			});
			previousFocus = undefined;
			activate();
		}
		flush();
		gamepad?.refresh();
	}

	function setPlayerOpen(open: boolean) {
		if (state.playerOpen === open) return;
		state.playerOpen = open;
		if (open) clearGamepadFocus();
		gamepad?.refresh();
	}

	function onSearchInput(value: string) {
		clearTimeout(state.searchTimer);
		state.searchTimer = setTimeout(() => {
			state.searchValue = state.searchInput?.value ?? value;
			renderJumpBackIn();
			updateFilteredGames(true);
		}, 90);
	}

	const controller: GamesController = {
		setPanel(element) {
			state.panel = element;
		},
		setSearchInput(element) {
			state.searchInput = element;
		},
		setSortInput(element) {
			state.sortInput = element;
		},
		setCategories(element) {
			state.categories = element;
		},
		setGrid(element) {
			state.grid = element;
		},
		setSpacer(element) {
			state.spacer = element;
		},
		start,
		panelHidden: () => signals.panelHidden(),
		countLabelText: () => signals.countLabelText(),
		countLabelHidden: () => signals.countLabelHidden(),
		emptyHidden: () => signals.emptyHidden(),
		randomDisabled: () => signals.randomDisabled(),
		refreshDisabled: () => signals.refreshDisabled(),
		clearPlaytimeHidden: () => signals.clearPlaytimeHidden(),
		categories: () => signals.categoryEntries(),
		activeCategory: () => signals.activeCategorySignal(),
		jumpItems: () => signals.jumpItems(),
		jumpHidden: () => signals.jumpHidden(),
		visibleGames: () => signals.visibleGames(),
		visibleStart: () => signals.visibleStart(),
		columns: () => signals.columns(),
		spacerHeight: () => signals.spacerHeight(),
		gridElement: () => state.grid,
		isPrivate,
		isFavorite: (url) => {
			const normalized = normalizePreferenceUrl(url);
			return normalized !== undefined && signals.favoritesSignal().includes(normalized);
		},
		hiddenEntry: (url) => hiddenGameFor(url, signals.hiddenGamesSignal()),
		playtimeSeconds: (url) => getPlaytimeSeconds(signals.playtimeSignal(), url),
		onSearchInput,
		onSortChange: (value) => {
			state.sortMode = value === 'provider' || value === 'playtime' ? value : 'title';
			updateFilteredGames(true);
		},
		randomPlay: () => {
			const { filteredGames } = state;
			if (!filteredGames.length) return;
			launch(filteredGames[Math.floor(Math.random() * filteredGames.length)]);
		},
		openCollectionsDialog: openCollections,
		openClearPlaytimeDialog: () => {
			if (!state.panel) return;
			openClearPlaytimeDialog(state.panel, { syncPreferences: syncPreferenceState, notify });
		},
		openSavesDialog: () => {
			if (!state.panel) return;
			openSavesDialog(state.panel, { knownGameOrigins: library.knownGameOrigins, notify });
		},
		refreshCatalog: () => onRefresh?.(),
		launch,
		toggleFavorite: (game) => {
			toggleGameFavorite(game.url);
			syncPreferenceState();
		},
		restoreGame: (game) => {
			if (!unhideGame(game.url)) return;
			notify('Game restored');
			syncPreferenceState();
		},
		openGameMenu,
		openCategoryMenu,
		selectCategoryButton: (id) => {
			setActiveCategory(id);
			updateFilteredGames(true);
		},
		attachPreview: (preview, handle) => {
			previewHandles.set(preview, handle);
			previewObserver.observe(preview);
		},
		detachPreview: (preview) => {
			previewObserver.unobserve(preview);
			previewHandles.delete(preview);
		},
	};

	function setLoading(value: boolean) {
		state.loading = value;
		signals.setRefreshDisabled(value);
		if (!value) updateFilteredGames();
		else scheduleRender();
		flush();
	}

	function destroy() {
		gamepad?.dispose();
		gamepadInput.abort();
		clearGamepadFocus();
		window.removeEventListener('resize', scheduleRender);
		scrollInput.abort();
		resizeObserver?.disconnect();
		previewObserver.disconnect();
		cancelAnimationFrame(state.renderFrame);
		clearTimeout(state.searchTimer);
		if (state.panel) disposeGameDialogs(state.panel);
		disposeView?.();
		previewHandles.clear();
	}

	disposeView = mountGamesView(container, controller);

	return {
		activate,
		setGames: library.setGames,
		setLoading,
		getState,
		restoreState: library.restoreState,
		selectCategory: library.selectCategory,
		setVisible,
		setPlayerOpen,
		refreshPreferences: syncPreferenceState,
		destroy,
	};
}
