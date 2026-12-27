import { collectionCategoryPrefix, type GameCard } from '../card';
import {
	favoritesCategoryId,
	gameCategories,
	hiddenCategoryId,
	mostPlayedCategoryId,
	recentCategoryId,
} from '../categories';
import {
	applyHiddenOrder,
	applyRecentOrder,
	excludeHiddenGames,
	filterFavoriteGames,
	mostPlayedGames,
	type GameCollection,
	type HiddenGame,
	type PlaytimeMap,
	type RecentGame,
} from '../preferences';

export { favoritesCategoryId, gameCategories, mostPlayedCategoryId, recentCategoryId };
export const maxJumpBackInGames = 8;

export function collectionCategoryId(id: string): string {
	return `${collectionCategoryPrefix}${id}`;
}

function isSpecialCategory(category: string): boolean {
	return (
		category === favoritesCategoryId ||
		category === recentCategoryId ||
		category === mostPlayedCategoryId ||
		category === hiddenCategoryId ||
		category.startsWith(collectionCategoryPrefix)
	);
}

export type GameFilterOptions = {
	query: string;
	category: string;
	favorites?: readonly string[];
	recent?: readonly Pick<RecentGame, 'url'>[];
	hidden?: readonly Pick<HiddenGame, 'url'>[];
	collections?: readonly GameCollection[];
	playtime?: PlaytimeMap;
};

export function filterGames(games: GameCard[], options: GameFilterOptions): GameCard[] {
	const {
		query,
		category,
		favorites = [],
		recent = [],
		hidden = [],
		collections = [],
		playtime = {},
	} = options;
	const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	let pool: GameCard[];
	if (category === hiddenCategoryId) {
		pool = applyHiddenOrder(games, hidden);
	} else {
		const visible = excludeHiddenGames(games, hidden);
		if (category === favoritesCategoryId) {
			pool = filterFavoriteGames(visible, favorites);
		} else if (category === recentCategoryId) {
			pool = applyRecentOrder(visible, recent);
		} else if (category === mostPlayedCategoryId) {
			pool = mostPlayedGames(visible, playtime);
		} else if (category.startsWith(collectionCategoryPrefix)) {
			const collection = collections.find(
				(item) => collectionCategoryId(item.id) === category,
			);
			pool = collection
				? applyRecentOrder(
						visible,
						collection.games.map((url) => ({ url })),
					)
				: [];
		} else {
			pool = visible;
		}
	}
	return pool.filter(
		(game) =>
			(category === hiddenCategoryId || terms.length > 0 || game.source !== 'dogeub') &&
			(category === 'all' || isSpecialCategory(category) || game.tags.includes(category)) &&
			terms.every((term) => game.searchValue.includes(term)),
	);
}

export function jumpBackInGames(
	games: readonly GameCard[],
	recent: readonly Pick<RecentGame, 'url'>[],
	hidden: readonly Pick<HiddenGame, 'url'>[] = [],
): GameCard[] {
	return applyRecentOrder(excludeHiddenGames(games, hidden), recent);
}

export function visibleCategories(games: GameCard[]) {
	const mainGames = games.filter((game) => game.source !== 'dogeub');
	return gameCategories.filter(
		(category) =>
			category.id === 'all' || mainGames.some((game) => game.tags.includes(category.id)),
	);
}
