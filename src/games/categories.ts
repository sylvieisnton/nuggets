export const gameCategories = [
	{ id: 'all', label: 'All' },
	{ id: 'popular', label: 'Popular' },
	{ id: 'multiplayer', label: 'Multiplayer' },
	{ id: 'horror', label: 'Horror' },
	{ id: 'emulator', label: 'Emulators' },
] as const;

export const personalCategories = {
	mostPlayed: { id: 'most-played', label: 'Most played', icon: 'flame' },
	favorites: { id: 'favorites', label: 'Favorites', icon: 'heart' },
	recent: { id: 'recent', label: 'Recent', icon: 'clock' },
	hidden: { id: 'hidden', label: 'Hidden', icon: 'flag' },
} as const;

export const mostPlayedCategoryId = personalCategories.mostPlayed.id;
export const favoritesCategoryId = personalCategories.favorites.id;
export const recentCategoryId = personalCategories.recent.id;
export const hiddenCategoryId = personalCategories.hidden.id;
