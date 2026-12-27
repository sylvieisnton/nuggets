import { storage } from '../../shared/storage';
import { normalizeGameUrl } from '../importers';
import { isHttpUrl, parseJson } from '../../shared/utils';

export const gameFavoritesKey = 'gameFavorites';
export const gameRecentKey = 'gameRecent';
export const gameCollectionsKey = 'gameCollections';
export const gamePlaytimeKey = 'gamePlaytime';
export const gameHiddenKey = 'gameHidden';
export const maxRecentGames = 12;
export const maxCollections = 50;
export const maxCollectionNameLength = 60;
export const maxCollectionGames = 500;
export const maxPlaytimeEntries = 300;
export const maxPlaytimeSeconds = 1000000000;
export const maxHiddenGames = 300;

export type PlayableGame = { url: string };

export function normalizePreferenceUrl(url: unknown): string | undefined {
	if (!isHttpUrl(url)) return undefined;
	const normalized = normalizeGameUrl(url);
	return isHttpUrl(normalized) ? normalized : undefined;
}

export function readJson(key: string): unknown {
	const raw = storage[key];
	return typeof raw === 'string' ? parseJson(raw) : undefined;
}

export function writeJson(key: string, value: unknown): void {
	try {
		storage[key] = JSON.stringify(value);
	} catch {}
}

export function normalizeUrlList(values: unknown): string[] {
	if (!Array.isArray(values)) return [];
	const urls: string[] = [];
	const seen = new Set<string>();
	for (const value of values) {
		const url = normalizePreferenceUrl(value);
		if (!url || seen.has(url)) continue;
		seen.add(url);
		urls.push(url);
	}
	return urls;
}

export function normalizeByUrl<Entry extends PlayableGame>(
	values: unknown,
	parse: (value: unknown) => Entry | undefined,
	max: number,
): Entry[] {
	if (!Array.isArray(values)) return [];
	const entries: Entry[] = [];
	const seen = new Set<string>();
	for (const value of values) {
		const entry = parse(value);
		if (!entry || seen.has(entry.url)) continue;
		seen.add(entry.url);
		entries.push(entry);
		if (entries.length >= max) break;
	}
	return entries;
}
