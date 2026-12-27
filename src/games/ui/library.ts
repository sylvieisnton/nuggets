import { flush } from 'solid-js';
import type { GameCard } from '../card';
import { personalCategories } from '../categories';
import {
	applyHiddenOrder,
	applyRecentOrder,
	excludeHiddenGames,
	filterFavoriteGames,
	getPlaytimeSeconds,
	mostPlayedGames,
	readCollections,
	readGameFavorites,
	readHiddenGames,
	readPlaytime,
	readRecentGames,
	sortGamesByPlaytime,
} from '../preferences';
import type { CategoryEntry, GamesViewState } from './controller-types';
import {
	collectionCategoryId,
	filterGames,
	jumpBackInGames,
	maxJumpBackInGames,
	visibleCategories,
} from './filtering';
import type { GamesSignals, GamesState } from './state';
import { parseHttpUrl } from '../../shared/utils';

export function createGameLibrary(
	state: GamesState,
	signals: GamesSignals,
	{
		activate,
		onCategoryChange,
	}: { activate: () => void; onCategoryChange?: (category: string) => void },
) {
	const {
		setRandomDisabled,
		setClearPlaytimeHidden,
		setCategoryEntries,
		setActiveCategorySignal,
		setJumpItems,
		setJumpHidden,
		setFavoritesSignal,
		setHiddenGamesSignal,
		setPlaytimeSignal,
	} = signals;

	function setActiveCategory(value: string) {
		state.activeCategory = value;
		setActiveCategorySignal(value);
	}

	function loadPreferences() {
		state.favorites = readGameFavorites();
		state.recentGames = readRecentGames();
		state.hiddenGames = readHiddenGames();
		state.playtime = readPlaytime();
		state.collections = readCollections();
		setFavoritesSignal(state.favorites);
		setHiddenGamesSignal(state.hiddenGames);
		setPlaytimeSignal(state.playtime);
		setClearPlaytimeHidden(Object.keys(state.playtime).length === 0);
	}

	function syncPreferenceState() {
		loadPreferences();
		renderCategories();
		renderJumpBackIn();
		updateFilteredGames();
	}

	function notifyCategory(force = false) {
		if (!force && state.notifiedCategory === state.activeCategory) return;
		state.notifiedCategory = state.activeCategory;
		onCategoryChange?.(state.activeCategory);
	}

	function updateFilteredGames(resetScroll = false) {
		notifyCategory();
		const sourceGames =
			state.sortMode === 'playtime'
				? sortGamesByPlaytime(state.allGames, state.playtime)
				: state.sortMode === 'provider'
					? state.providerGames
					: state.allGames;
		state.filteredGames = filterGames(sourceGames, {
			query: state.searchValue,
			category: state.activeCategory,
			favorites: state.favorites,
			recent: state.recentGames,
			hidden: state.hiddenGames,
			collections: state.collections,
			playtime: state.playtime,
		});
		setRandomDisabled(state.filteredGames.length === 0);
		if (resetScroll) {
			state.pendingScroll = undefined;
			state.scrollTop = 0;
			if (state.grid) state.grid.scrollTop = 0;
		}
		renderJumpBackIn();
		activate();
		flush();
	}

	function renderJumpBackIn() {
		const items =
			state.searchValue.trim() === '' && state.activeCategory === 'all'
				? jumpBackInGames(state.allGames, state.recentGames, state.hiddenGames).slice(
						0,
						maxJumpBackInGames,
					)
				: [];
		const signature = items
			.map((game) => `${game.id}:${getPlaytimeSeconds(state.playtime, game.url)}`)
			.join('|');
		if (signature === state.jumpSignature) return;
		state.jumpSignature = signature;
		setJumpHidden(items.length === 0);
		setJumpItems(
			items.map((game) => ({
				game,
				seconds: getPlaytimeSeconds(state.playtime, game.url),
			})),
		);
	}

	function renderCategories() {
		const visibleGames = excludeHiddenGames(state.allGames, state.hiddenGames);
		const entries: CategoryEntry[] = visibleCategories(visibleGames).map(({ id, label }) => ({
			id,
			label,
		}));
		const { hidden, ...personal } = personalCategories;
		const hasGames: Record<keyof typeof personal, () => boolean> = {
			mostPlayed: () => mostPlayedGames(visibleGames, state.playtime).length > 0,
			favorites: () => filterFavoriteGames(visibleGames, state.favorites).length > 0,
			recent: () => applyRecentOrder(visibleGames, state.recentGames).length > 0,
		};
		for (const key of Object.keys(personal) as (keyof typeof personal)[]) {
			if (hasGames[key]()) entries.push(personal[key]);
		}
		for (const collection of state.collections) {
			entries.push({
				id: collectionCategoryId(collection.id),
				label: collection.name,
				icon: 'folder',
			});
		}
		if (applyHiddenOrder(state.allGames, state.hiddenGames).length > 0) {
			entries.push(hidden);
		}
		if (state.pendingCategory !== undefined && state.allGames.length > 0) {
			setActiveCategory(state.pendingCategory);
			state.pendingCategory = undefined;
		}
		if (state.allGames.length > 0 && !entries.some(({ id }) => id === state.activeCategory)) {
			setActiveCategory('all');
		}
		setCategoryEntries(entries);
	}

	function getState(): GamesViewState {
		const query = state.searchInput?.value ?? '';
		const currentScroll =
			state.grid && state.grid.clientHeight ? state.grid.scrollTop : state.scrollTop;
		const sort = state.sortInput?.value;
		return {
			query,
			sort: sort === 'provider' ? 'provider' : sort === 'playtime' ? 'playtime' : 'title',
			category: state.activeCategory,
			scrollTop: query === state.searchValue ? (state.pendingScroll ?? currentScroll) : 0,
		};
	}

	function restoreState(view: GamesViewState) {
		clearTimeout(state.searchTimer);
		if (state.searchInput) state.searchInput.value = view.query;
		state.searchValue = view.query;
		state.sortMode = view.sort === 'provider' || view.sort === 'playtime' ? view.sort : 'title';
		if (state.sortInput) state.sortInput.value = state.sortMode;
		state.activeCategory = view.category;
		setActiveCategorySignal(state.activeCategory);
		state.pendingCategory = undefined;
		loadPreferences();
		state.pendingScroll = view.scrollTop;
		renderCategories();
		renderJumpBackIn();
		updateFilteredGames();
	}

	function selectCategory(category: string) {
		const target = typeof category === 'string' && category ? category : 'all';
		if (state.allGames.length === 0) {
			state.pendingCategory = target;
			setActiveCategory(target);
			updateFilteredGames(true);
			return;
		}
		state.pendingCategory = undefined;
		setActiveCategory(target);
		renderCategories();
		notifyCategory(true);
		updateFilteredGames(true);
	}

	function setGames(games: GameCard[]) {
		state.allGames = games;
		state.providerGames = [...state.allGames].sort(
			(a, b) =>
				a.providerLabel.localeCompare(b.providerLabel) || a.title.localeCompare(b.title),
		);
		renderCategories();
		renderJumpBackIn();
		updateFilteredGames();
	}

	function knownGameOrigins(): Set<string> {
		const origins = new Set<string>();
		const add = (url: string) => {
			const parsed = parseHttpUrl(url);
			if (parsed) origins.add(parsed.origin);
		};
		for (const game of state.allGames) add(game.url);
		for (const entry of state.recentGames) add(entry.url);
		return origins;
	}

	return {
		setActiveCategory,
		syncPreferenceState,
		updateFilteredGames,
		renderJumpBackIn,
		renderCategories,
		getState,
		restoreState,
		selectCategory,
		setGames,
		knownGameOrigins,
	};
}

export type GameLibrary = ReturnType<typeof createGameLibrary>;
