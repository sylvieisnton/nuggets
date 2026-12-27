import { storage } from '../../shared/storage';
import { isRecord } from '../../shared/utils';
import {
	gameFavoritesKey,
	gameRecentKey,
	maxRecentGames,
	normalizeByUrl,
	normalizePreferenceUrl,
	normalizeUrlList,
	readJson,
	writeJson,
	type PlayableGame,
} from './common';

export type RecentGame = {
	url: string;
	title: string;
	image: string;
	source: string;
	time: number;
};

export function readGameFavorites(): string[] {
	return normalizeUrlList(readJson(gameFavoritesKey));
}

export function writeGameFavorites(urls: readonly string[]): void {
	writeJson(gameFavoritesKey, normalizeUrlList(urls));
}

export function isGameFavorite(url: string): boolean {
	const normalized = normalizePreferenceUrl(url);
	return normalized !== undefined && readGameFavorites().includes(normalized);
}

export function toggleGameFavorite(url: string): boolean {
	const normalized = normalizePreferenceUrl(url);
	if (!normalized) return false;
	const favorites = readGameFavorites();
	const index = favorites.indexOf(normalized);
	if (index === -1) favorites.push(normalized);
	else favorites.splice(index, 1);
	writeGameFavorites(favorites);
	return index === -1;
}

export function filterFavoriteGames<Game extends PlayableGame>(
	games: readonly Game[],
	favorites: readonly string[],
): Game[] {
	const urls = new Set(normalizeUrlList(favorites));
	if (!urls.size) return [];
	return games.filter((game) => {
		const url = normalizePreferenceUrl(game.url);
		return url !== undefined && urls.has(url);
	});
}

function parseRecentGame(value: unknown): RecentGame | undefined {
	if (!isRecord(value)) return undefined;
	const url = normalizePreferenceUrl(value.url);
	if (!url) return undefined;
	if (typeof value.title !== 'string') return undefined;
	if (typeof value.time !== 'number' || !Number.isFinite(value.time)) return undefined;
	return {
		url,
		title: value.title,
		image: typeof value.image === 'string' ? value.image : '',
		source: typeof value.source === 'string' ? value.source : '',
		time: value.time,
	};
}

export function readRecentGames(): RecentGame[] {
	return normalizeByUrl(readJson(gameRecentKey), parseRecentGame, maxRecentGames);
}

function writeRecentGames(recent: readonly RecentGame[]): void {
	writeJson(gameRecentKey, normalizeByUrl(recent, parseRecentGame, maxRecentGames));
}

export function recordRecentGame(
	game: { url: string; title: string; image?: string; source?: string },
	now = Date.now(),
): RecentGame[] {
	const url = normalizePreferenceUrl(game.url);
	if (!url) return readRecentGames();
	const entry: RecentGame = {
		url,
		title: game.title,
		image: game.image ?? '',
		source: game.source ?? '',
		time: now,
	};
	const recent = [entry, ...readRecentGames().filter((item) => item.url !== url)].slice(
		0,
		maxRecentGames,
	);
	writeRecentGames(recent);
	return recent;
}

export function clearRecentGames(): void {
	try {
		delete storage[gameRecentKey];
	} catch {}
}

export function applyRecentOrder<Game extends PlayableGame>(
	games: readonly Game[],
	recent: readonly Pick<RecentGame, 'url'>[],
): Game[] {
	if (!games.length || !recent.length) return [];
	const byUrl = new Map<string, Game>();
	for (const game of games) {
		const url = normalizePreferenceUrl(game.url);
		if (url && !byUrl.has(url)) byUrl.set(url, game);
	}
	const ordered: Game[] = [];
	const seen = new Set<string>();
	for (const entry of recent) {
		const url = normalizePreferenceUrl(entry.url);
		if (!url || seen.has(url)) continue;
		const game = byUrl.get(url);
		if (!game) continue;
		seen.add(url);
		ordered.push(game);
	}
	return ordered;
}
