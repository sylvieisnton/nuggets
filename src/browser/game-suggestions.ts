import { gamesCacheKey, loadImportedGames, readCachedImports } from '../games/loader';
import { isGameHidden, readHiddenGames } from '../games/preferences';
import type { CompactGame } from '../games/types';
import { storage } from '../shared/storage';

export const gameSuggestionLimit = 4;
const minQueryLength = 2;

let loaded: readonly CompactGame[] | undefined;
let loading: Promise<boolean> | undefined;
let parsed: { raw: string | undefined; games: readonly CompactGame[] | null } | undefined;

function cachedGames(): readonly CompactGame[] | null {
	const raw = storage[gamesCacheKey];
	if (!parsed || parsed.raw !== raw) parsed = { raw, games: readCachedImports() };
	return parsed.games;
}

function rank(name: string, query: string): number {
	if (name.startsWith(query)) return 3;
	if (name.split(/[^a-z0-9]+/).some((word) => word.startsWith(query))) return 2;
	return name.includes(query) ? 1 : 0;
}

function titleKey(name: string): string {
	return name
		.toLowerCase()
		.split(', ', 1)[0]
		.replace(/\s+1$/, '')
		.replace(/[^a-z0-9]+/g, '');
}

function distinctTitles(games: readonly CompactGame[]): CompactGame[] {
	const seen = new Set<string>();
	return games.filter((game) => {
		const key = titleKey(game.name) || game.url;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

export function matchGames(
	query: string,
	games: readonly CompactGame[],
	limit = gameSuggestionLimit,
): CompactGame[] {
	const lower = query.trim().toLowerCase();
	if (lower.length < minQueryLength) return [];
	const hidden = readHiddenGames();
	const ranked = games
		.map((game) => ({ game, score: rank(game.name.toLowerCase(), lower) }))
		.filter(({ game, score }) => score > 0 && !isGameHidden(game.url, hidden))
		.sort((a, b) => b.score - a.score || a.game.name.length - b.game.name.length)
		.map(({ game }) => game);
	return distinctTitles(ranked).slice(0, limit);
}

export function availableGames(): readonly CompactGame[] {
	return cachedGames() ?? loaded ?? [];
}

export function suggestGames(query: string): CompactGame[] {
	return matchGames(query, availableGames());
}

export function loadGameSuggestions(): Promise<boolean> {
	if (loaded || cachedGames()) return Promise.resolve(false);
	loading ??= loadImportedGames()
		.then((games) => {
			loaded = games.map(({ id, title, url, tags, source, image }) => ({
				id,
				name: title,
				url,
				tags,
				source: source as CompactGame['source'],
				image,
			}));
			return true;
		})
		.catch(() => {
			loading = undefined;
			return false;
		});
	return loading;
}
