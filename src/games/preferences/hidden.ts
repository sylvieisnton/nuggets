import { storage } from '../../shared/storage';
import { isRecord } from '../../shared/utils';
import {
	gameHiddenKey,
	maxHiddenGames,
	normalizeByUrl,
	normalizePreferenceUrl,
	readJson,
	writeJson,
	type PlayableGame,
} from './common';
import { applyRecentOrder } from './favorites';

export const hiddenGameReasons = ['hidden', 'broken'] as const;
export type HiddenGameReason = (typeof hiddenGameReasons)[number];

export type HiddenGame = {
	url: string;
	title: string;
	reason: HiddenGameReason;
	time: number;
};

function parseHiddenGame(value: unknown): HiddenGame | undefined {
	if (!isRecord(value)) return undefined;
	const url = normalizePreferenceUrl(value.url);
	if (!url) return undefined;
	return {
		url,
		title: typeof value.title === 'string' ? value.title.slice(0, 200) : '',
		reason: value.reason === 'broken' ? 'broken' : 'hidden',
		time: typeof value.time === 'number' && Number.isFinite(value.time) ? value.time : 0,
	};
}

export function readHiddenGames(): HiddenGame[] {
	return normalizeByUrl(readJson(gameHiddenKey), parseHiddenGame, maxHiddenGames);
}

export function writeHiddenGames(hidden: readonly HiddenGame[]): void {
	writeJson(gameHiddenKey, normalizeByUrl(hidden, parseHiddenGame, maxHiddenGames));
}

export function hideGame(
	game: { url: string; title?: string },
	reason: HiddenGameReason = 'hidden',
	now = Date.now(),
): HiddenGame[] {
	const url = normalizePreferenceUrl(game.url);
	if (!url) return readHiddenGames();
	const entry: HiddenGame = {
		url,
		title: (game.title ?? '').slice(0, 200),
		reason,
		time: now,
	};
	const hidden = [entry, ...readHiddenGames().filter((item) => item.url !== url)].slice(
		0,
		maxHiddenGames,
	);
	writeHiddenGames(hidden);
	return hidden;
}

export function unhideGame(url: string): boolean {
	const normalized = normalizePreferenceUrl(url);
	if (!normalized) return false;
	const hidden = readHiddenGames();
	const next = hidden.filter((entry) => entry.url !== normalized);
	if (next.length === hidden.length) return false;
	writeHiddenGames(next);
	return true;
}

export function clearHiddenGames(): void {
	try {
		delete storage[gameHiddenKey];
	} catch {}
}

export function isGameHidden(url: string, hidden?: readonly HiddenGame[]): boolean {
	const normalized = normalizePreferenceUrl(url);
	if (!normalized) return false;
	const list = hidden ?? readHiddenGames();
	return list.some((entry) => entry.url === normalized);
}

export function hiddenGameFor(url: string, hidden: readonly HiddenGame[]): HiddenGame | undefined {
	const normalized = normalizePreferenceUrl(url);
	if (!normalized) return undefined;
	return hidden.find((entry) => entry.url === normalized);
}

export function excludeHiddenGames<Game extends PlayableGame>(
	games: readonly Game[],
	hidden: readonly Pick<HiddenGame, 'url'>[],
): Game[] {
	if (!hidden.length) return [...games];
	const urls = new Set(
		hidden
			.map((entry) => normalizePreferenceUrl(entry.url))
			.filter((url): url is string => url !== undefined),
	);
	if (!urls.size) return [...games];
	return games.filter((game) => {
		const url = normalizePreferenceUrl(game.url);
		return url === undefined || !urls.has(url);
	});
}

export function applyHiddenOrder<Game extends PlayableGame>(
	games: readonly Game[],
	hidden: readonly Pick<HiddenGame, 'url'>[],
): Game[] {
	return applyRecentOrder(games, hidden);
}
