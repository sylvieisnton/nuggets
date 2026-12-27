import { createSignal } from 'solid-js';
import type { GameCard } from '../card';
import {
	readCollections,
	readGameFavorites,
	readHiddenGames,
	readPlaytime,
	readRecentGames,
	type GameCollection,
	type HiddenGame,
	type PlaytimeMap,
	type RecentGame,
} from '../preferences';
import type { CategoryEntry, GameJumpItem, GamesViewState } from './controller-types';

export type GamesState = {
	panel?: HTMLElement;
	searchInput?: HTMLInputElement;
	sortInput?: HTMLSelectElement;
	categories?: HTMLElement;
	grid?: HTMLElement;
	spacer?: HTMLElement;
	allGames: GameCard[];
	providerGames: GameCard[];
	filteredGames: GameCard[];
	activeCategory: string;
	pendingCategory?: string;
	notifiedCategory?: string;
	searchValue: string;
	sortMode: GamesViewState['sort'];
	renderedRange: string;
	renderFrame: number;
	searchTimer?: ReturnType<typeof setTimeout>;
	loading: boolean;
	scrollTop: number;
	pendingScroll?: number;
	favorites: string[];
	recentGames: RecentGame[];
	hiddenGames: HiddenGame[];
	playtime: PlaytimeMap;
	collections: GameCollection[];
	jumpSignature: string;
	playerOpen: boolean;
};

export function createGamesState(): GamesState {
	return {
		allGames: [],
		providerGames: [],
		filteredGames: [],
		activeCategory: 'all',
		searchValue: '',
		sortMode: 'title',
		renderedRange: '',
		renderFrame: 0,
		loading: false,
		scrollTop: 0,
		favorites: readGameFavorites(),
		recentGames: readRecentGames(),
		hiddenGames: readHiddenGames(),
		playtime: readPlaytime(),
		collections: readCollections(),
		jumpSignature: '',
		playerOpen: false,
	};
}

export function createGamesSignals(state: GamesState) {
	const [panelHidden, setPanelHidden] = createSignal(false);
	const [countLabelText, setCountLabelText] = createSignal('');
	const [countLabelHidden, setCountLabelHidden] = createSignal(false);
	const [emptyHidden, setEmptyHidden] = createSignal(false);
	const [randomDisabled, setRandomDisabled] = createSignal(false);
	const [refreshDisabled, setRefreshDisabled] = createSignal(false);
	const [clearPlaytimeHidden, setClearPlaytimeHidden] = createSignal(
		Object.keys(state.playtime).length === 0,
	);
	const [categoryEntries, setCategoryEntries] = createSignal<CategoryEntry[]>([]);
	const [activeCategorySignal, setActiveCategorySignal] = createSignal('all');
	const [jumpItems, setJumpItems] = createSignal<GameJumpItem[]>([]);
	const [jumpHidden, setJumpHidden] = createSignal(true);
	const [visibleGames, setVisibleGames] = createSignal<GameCard[]>([]);
	const [visibleStart, setVisibleStart] = createSignal(0);
	const [columns, setColumns] = createSignal(1);
	const [spacerHeight, setSpacerHeight] = createSignal(0);
	const [favoritesSignal, setFavoritesSignal] = createSignal(state.favorites);
	const [hiddenGamesSignal, setHiddenGamesSignal] = createSignal(state.hiddenGames);
	const [playtimeSignal, setPlaytimeSignal] = createSignal(state.playtime);

	return {
		panelHidden,
		setPanelHidden,
		countLabelText,
		setCountLabelText,
		countLabelHidden,
		setCountLabelHidden,
		emptyHidden,
		setEmptyHidden,
		randomDisabled,
		setRandomDisabled,
		refreshDisabled,
		setRefreshDisabled,
		clearPlaytimeHidden,
		setClearPlaytimeHidden,
		categoryEntries,
		setCategoryEntries,
		activeCategorySignal,
		setActiveCategorySignal,
		jumpItems,
		setJumpItems,
		jumpHidden,
		setJumpHidden,
		visibleGames,
		setVisibleGames,
		visibleStart,
		setVisibleStart,
		columns,
		setColumns,
		spacerHeight,
		setSpacerHeight,
		favoritesSignal,
		setFavoritesSignal,
		hiddenGamesSignal,
		setHiddenGamesSignal,
		playtimeSignal,
		setPlaytimeSignal,
	};
}

export type GamesSignals = ReturnType<typeof createGamesSignals>;
