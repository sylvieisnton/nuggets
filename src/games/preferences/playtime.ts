import { storage } from '../../shared/storage';
import { isRecord } from '../../shared/utils';
import {
	gamePlaytimeKey,
	maxPlaytimeEntries,
	maxPlaytimeSeconds,
	normalizePreferenceUrl,
	readJson,
	writeJson,
	type PlayableGame,
} from './common';

export type PlaytimeEntry = {
	seconds: number;
	lastPlayed: number;
};

export type PlaytimeMap = Record<string, PlaytimeEntry>;

export function readPlaytime(): PlaytimeMap {
	const raw = readJson(gamePlaytimeKey);
	if (!isRecord(raw)) return {};
	const entries: { url: string; entry: PlaytimeEntry }[] = [];
	for (const [key, value] of Object.entries(raw)) {
		if (!isRecord(value)) continue;
		if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
		const url = normalizePreferenceUrl(key);
		if (!url) continue;
		if (typeof value.seconds !== 'number' || typeof value.lastPlayed !== 'number') continue;
		const seconds = value.seconds;
		const lastPlayed = value.lastPlayed;
		if (!Number.isFinite(seconds) || seconds <= 0) continue;
		entries.push({
			url,
			entry: {
				seconds: Math.min(maxPlaytimeSeconds, Math.round(seconds * 1000) / 1000),
				lastPlayed: Number.isFinite(lastPlayed) && lastPlayed > 0 ? lastPlayed : 0,
			},
		});
	}
	entries.sort((a, b) => b.entry.lastPlayed - a.entry.lastPlayed);
	const map: PlaytimeMap = {};
	for (const { url, entry } of entries.slice(0, maxPlaytimeEntries)) {
		if (Object.hasOwn(map, url)) continue;
		map[url] = entry;
	}
	return map;
}

export function writePlaytime(playtime: PlaytimeMap): void {
	const entries = Object.entries(playtime)
		.map(([url, entry]) => ({ url: normalizePreferenceUrl(url), entry }))
		.filter(
			(item): item is { url: string; entry: PlaytimeEntry } =>
				item.url !== undefined &&
				isRecord(item.entry) &&
				Number.isFinite(item.entry.seconds) &&
				item.entry.seconds > 0,
		)
		.sort((a, b) => (b.entry.lastPlayed ?? 0) - (a.entry.lastPlayed ?? 0))
		.slice(0, maxPlaytimeEntries);
	const map: PlaytimeMap = {};
	for (const { url, entry } of entries) {
		if (Object.hasOwn(map, url)) continue;
		map[url] = {
			seconds: Math.min(maxPlaytimeSeconds, Math.round(entry.seconds * 1000) / 1000),
			lastPlayed: Number.isFinite(entry.lastPlayed) ? entry.lastPlayed : 0,
		};
	}
	writeJson(gamePlaytimeKey, map);
}

export function getPlaytimeSeconds(playtime: PlaytimeMap, url: string): number {
	const normalized = normalizePreferenceUrl(url);
	if (!normalized) return 0;
	return playtime[normalized]?.seconds ?? 0;
}

export function addPlaytime(url: string, seconds: number, now = Date.now()): PlaytimeMap {
	const normalized = normalizePreferenceUrl(url);
	const playtime = readPlaytime();
	if (!normalized || !Number.isFinite(seconds) || seconds <= 0) return playtime;
	const previous = playtime[normalized];
	playtime[normalized] = {
		seconds: Math.min(maxPlaytimeSeconds, (previous?.seconds ?? 0) + seconds),
		lastPlayed: now,
	};
	writePlaytime(playtime);
	return readPlaytime();
}

export function clearGamePlaytime(url?: string): void {
	try {
		if (url === undefined) {
			delete storage[gamePlaytimeKey];
			return;
		}
		const normalized = normalizePreferenceUrl(url);
		if (!normalized) return;
		const playtime = readPlaytime();
		delete playtime[normalized];
		if (Object.keys(playtime).length) writePlaytime(playtime);
		else delete storage[gamePlaytimeKey];
	} catch {}
}

export function formatPlaytime(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds <= 0) return '';
	const total = Math.floor(seconds);
	if (total < 60) return `${total}s`;
	const minutes = Math.floor(total / 60);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function sortGamesByPlaytime<Game extends PlayableGame & { title?: string }>(
	games: readonly Game[],
	playtime: PlaytimeMap,
): Game[] {
	const scored = games.map((game) => ({
		game,
		seconds: getPlaytimeSeconds(playtime, game.url),
	}));
	scored.sort(
		(a, b) =>
			b.seconds - a.seconds ||
			(a.game.title ?? '').localeCompare(b.game.title ?? '') ||
			a.game.url.localeCompare(b.game.url),
	);
	return scored.map(({ game }) => game);
}

export function mostPlayedGames<Game extends PlayableGame & { title?: string }>(
	games: readonly Game[],
	playtime: PlaytimeMap,
): Game[] {
	return sortGamesByPlaytime(games, playtime).filter(
		(game) => getPlaytimeSeconds(playtime, game.url) > 0,
	);
}
