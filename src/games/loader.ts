import { proxiedUrl } from '../proxy';
import { storage } from '../shared/storage';
import { startCatalogWorker } from './catalog-worker';
import { catalogUrls, sourceRegistry } from './importers';
import { type CompactGame, type ImportResult, type ImportedSource } from './types';
import { isHttpUrl, isRecord } from '../shared/utils';
import { mapGame, type GameCard } from './ui';

export const gamesCacheKey = 'gamesCatalog';
export const gamesCacheLifetime = 86400000;
export const gamesCacheClockSkew = 300000;
export const gamesCacheVersion = 4;

const primarySources = sourceRegistry.filter((s) => !s.searchOnly).map((s) => s.id);
const searchOnlySources = sourceRegistry.filter((s) => s.searchOnly).map((s) => s.id);
const relayOnlySources = new Set<ImportedSource>(
	sourceRegistry.filter((s) => !s.cors).map((s) => s.id),
);

function isSearchOnly(source: unknown): boolean {
	return searchOnlySources.some((id) => id === source);
}

let pendingImports: Promise<CompactGame[]> | undefined;
let partialImports: CompactGame[] | undefined;
let pendingSearchOnly: Promise<CompactGame[]> | undefined;
let searchOnlyImports: CompactGame[] | undefined;

export function resetGamesLoader(): void {
	pendingImports = undefined;
	partialImports = undefined;
	pendingSearchOnly = undefined;
	searchOnlyImports = undefined;
}

function isCompactGame(game: unknown): game is CompactGame {
	return (
		isRecord(game) &&
		typeof game.id === 'string' &&
		typeof game.name === 'string' &&
		isHttpUrl(game.url) &&
		Array.isArray(game.tags) &&
		Array.from(game.tags).every((tag) => typeof tag === 'string') &&
		sourceRegistry.some(({ id }) => id === game.source) &&
		typeof game.image === 'string' &&
		(game.image === '' || isHttpUrl(game.image))
	);
}

function isCompactGameList(value: unknown): value is CompactGame[] {
	if (!Array.isArray(value)) return false;
	for (const game of value) if (!isCompactGame(game)) return false;
	return true;
}

export function readCachedImports(now = Date.now()): CompactGame[] | null {
	try {
		const cached: unknown = JSON.parse(storage[gamesCacheKey]);
		if (
			!isRecord(cached) ||
			cached.version !== gamesCacheVersion ||
			typeof cached.updatedAt !== 'number' ||
			!Number.isFinite(cached.updatedAt) ||
			now - cached.updatedAt > gamesCacheLifetime ||
			cached.updatedAt - now > gamesCacheClockSkew ||
			!Array.isArray(cached.games)
		) {
			return null;
		}
		const games = Array.from(cached.games).filter(
			(game) => !(isRecord(game) && isSearchOnly(game.source)),
		);
		if (!isCompactGameList(games)) return null;
		return games;
	} catch {
		return null;
	}
}

export function writeCachedImports(games: CompactGame[], now = Date.now()): void {
	try {
		storage[gamesCacheKey] = JSON.stringify({
			version: gamesCacheVersion,
			updatedAt: now,
			games: games
				.filter((game) => !isSearchOnly(game.source))
				.map(({ id, name, url, tags, source, image }) => ({
					id,
					name,
					url,
					tags,
					source,
					image,
				})),
		});
	} catch {}
}

function parseWorkerReply(data: unknown): ImportResult<CompactGame> {
	if (isRecord(data)) {
		if ('error' in data) {
			if (
				typeof data.error === 'string' &&
				data.error.trim() &&
				!('games' in data) &&
				!('complete' in data)
			) {
				throw new Error(data.error);
			}
		} else if (typeof data.complete === 'boolean' && isCompactGameList(data.games)) {
			return { complete: data.complete, games: data.games };
		}
	}
	throw new Error('Invalid game catalog worker reply');
}

async function catalogFallbacks(
	sources: readonly ImportedSource[],
): Promise<Record<string, string>> {
	const results = await Promise.allSettled(
		sources.map(async (source) => {
			const url = catalogUrls[source];
			const proxied = await proxiedUrl(url);
			return proxied ? ([url, proxied] as const) : undefined;
		}),
	);
	const fallbacks: Record<string, string> = {};
	for (const result of results) {
		if (result.status === 'fulfilled' && result.value) {
			fallbacks[result.value[0]] = result.value[1];
		}
	}
	return fallbacks;
}

async function relayCatalogs(sources: readonly ImportedSource[]): Promise<Record<string, string>> {
	if (typeof window === 'undefined' || !sources.length) return {};
	const { relayResponse } = await import('../proxy/single/fetch');
	const results = await Promise.allSettled(
		sources.map(async (source) => {
			const url = catalogUrls[source];
			const response = await relayResponse(url);
			if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
			return [url, await response.text()] as const;
		}),
	);
	const catalogs: Record<string, string> = {};
	for (const result of results) {
		if (result.status === 'fulfilled') catalogs[result.value[0]] = result.value[1];
	}
	return catalogs;
}

async function importThroughRelay(
	sources: readonly ImportedSource[],
): Promise<ImportResult<CompactGame>> {
	const [{ importCatalog }, { relayResponse }] = await Promise.all([
		import('./catalog-import'),
		import('../proxy/single/fetch'),
	]);
	return parseWorkerReply(await importCatalog({ sources }, relayResponse));
}

function requestImports(sources: readonly ImportedSource[]): Promise<ImportResult<CompactGame>> {
	if (typeof __NUGGETS_SINGLE__ !== 'undefined' && __NUGGETS_SINGLE__) {
		return importThroughRelay(sources);
	}
	return new Promise((resolve, reject) => {
		const worker = startCatalogWorker();
		let failed = false;
		function fail(error: unknown) {
			failed = true;
			worker.terminate();
			reject(error);
		}
		worker.addEventListener(
			'message',
			({ data }: MessageEvent<unknown>) => {
				worker.terminate();
				try {
					resolve(parseWorkerReply(data));
				} catch (error) {
					reject(error);
				}
			},
			{ once: true },
		);
		worker.addEventListener(
			'error',
			(event) => fail(new Error(event.message || 'Catalog worker failed')),
			{
				once: true,
			},
		);
		worker.addEventListener(
			'messageerror',
			() => fail(new Error('Could not read the imported catalog')),
			{
				once: true,
			},
		);
		void Promise.all([
			relayCatalogs(sources.filter((source) => relayOnlySources.has(source))),
			catalogFallbacks(sources.filter((source) => !relayOnlySources.has(source))),
		]).then(([catalogs, fallbacks]) => {
			if (failed) return;
			try {
				const request: {
					existingIds: string[];
					sources: readonly ImportedSource[];
					fallbacks: Record<string, string>;
					catalogs?: Record<string, string>;
				} = { existingIds: [], sources, fallbacks };
				if (Object.keys(catalogs).length) request.catalogs = catalogs;
				worker.postMessage(request);
			} catch (error) {
				fail(error);
			}
		});
	});
}

function byTitle(a: GameCard, b: GameCard): number {
	return a.title.localeCompare(b.title);
}

export async function loadImportedGames(existingIds: Set<string> = new Set()): Promise<GameCard[]> {
	const games =
		readCachedImports() ??
		partialImports ??
		(await (pendingImports ??= requestImports(primarySources)
			.then(({ games, complete }) => {
				const primary = games.filter((game) => !isSearchOnly(game.source));
				if (complete) writeCachedImports(primary);
				else partialImports = primary;
				return primary;
			})
			.finally(() => {
				pendingImports = undefined;
			})));
	return games
		.filter((game) => !isSearchOnly(game.source) && !existingIds.has(game.id))
		.map((game) => mapGame(game, game.source))
		.sort(byTitle);
}

export async function loadSearchOnlyGames(
	existingIds: Set<string> = new Set(),
): Promise<GameCard[]> {
	if (!searchOnlyImports) {
		const pending = (pendingSearchOnly ??= requestImports(searchOnlySources)
			.then(({ games }) => {
				searchOnlyImports = games.filter((game) => isSearchOnly(game.source));
				return searchOnlyImports;
			})
			.finally(() => {
				pendingSearchOnly = undefined;
			}));
		await pending;
	}
	return (searchOnlyImports ?? [])
		.filter((game) => isSearchOnly(game.source) && !existingIds.has(game.id))
		.map((game) => mapGame(game, game.source))
		.sort(byTitle);
}
