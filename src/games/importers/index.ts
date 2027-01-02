import { catalogTimeoutMs } from '../catalog-fetch';
import { catalogUrl as dogeubCatalogUrl, DogeUBGames } from './dogeub';
import { catalogUrl as gnMathCatalogUrl, GnMathGames } from './gn-math';
import { catalogUrl as seleniteCatalogUrl, SeleniteGames } from './selenite';
import { catalogUrl as truffledCatalogUrl, TruffledGames } from './truffled';
import { catalogUrl as velaraCatalogUrl, VelaraGames } from './velara';
import {
	isPlaceholderGameName,
	type CatalogFetch,
	type ImportedGame,
	type ImportResult,
	type ImportedSource,
} from '../types';

export type { GameEntry, ImportedGame } from '../types';

export const sourceRegistry = [
	{
		id: 'gnMath',
		url: gnMathCatalogUrl,
		importer: GnMathGames,
		searchOnly: false,
		cors: true,
	},
	{
		id: 'truffled',
		url: truffledCatalogUrl,
		importer: TruffledGames,
		searchOnly: false,
		cors: false,
	},
	{
		id: 'selenite',
		url: seleniteCatalogUrl,
		importer: SeleniteGames,
		searchOnly: false,
		cors: true,
	},
	{
		id: 'velara',
		url: velaraCatalogUrl,
		importer: VelaraGames,
		searchOnly: false,
		cors: false,
	},
	{
		id: 'dogeub',
		url: dogeubCatalogUrl,
		importer: DogeUBGames,
		searchOnly: true,
		cors: true,
	},
] as const;

export const catalogUrls = Object.fromEntries(
	sourceRegistry.map(({ id, url }) => [id, url]),
) as Record<ImportedSource, string>;

export const importerTimeoutMs = catalogTimeoutMs * 2 + 5000;

export function generateGameId(name: string): string {
	return name
		.toLowerCase()
		.replace(/\s+/g, '_')
		.replace(/[^a-z0-9_]/g, '')
		.replace(/_+/g, '_')
		.replace(/^_+|_+$/g, '');
}

export function normalizeGameUrl(url: string): string {
	try {
		const parsed = new URL(url);
		parsed.hash = '';
		if (parsed.hostname.startsWith('www.')) parsed.hostname = parsed.hostname.slice(4);
		if (parsed.pathname.length > 1)
			parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
		return parsed.href;
	} catch {
		return url;
	}
}

export function dedupeGames<
	Game extends { url: string; id?: string; name?: string; title?: string },
>(games: readonly Game[]): Game[] {
	const ids = new Set<string>();
	const urls = new Set<string>();
	const unique: Game[] = [];
	for (const game of games) {
		const title = game.name ?? game.title ?? '';
		const titleId = generateGameId(title.replace(/,\s*webport\s*$/i, ''));
		const suppliedId = game.id ? generateGameId(game.id.replace(/,\s*webport\s*$/i, '')) : '';
		const candidates = [titleId, suppliedId].filter(Boolean);
		const url = normalizeGameUrl(game.url);
		if (candidates.some((id) => ids.has(id)) || urls.has(url)) continue;
		for (const id of candidates) ids.add(id);
		urls.add(url);
		unique.push(game);
	}
	return unique;
}

async function withTimeout<T>(promise: Promise<T>, source: string): Promise<T> {
	let timeout: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			promise,
			new Promise<never>((_, reject) => {
				timeout = setTimeout(
					() =>
						reject(
							new Error(
								`[ImportedGames] "${source}" timed out after ${importerTimeoutMs}ms`,
							),
						),
					importerTimeoutMs,
				);
			}),
		]);
	} finally {
		clearTimeout(timeout);
	}
}

export class ImportedGames {
	constructor(private readonly fetch: CatalogFetch) {}

	async loadCatalogEntries(
		sources: readonly ImportedSource[] = sourceRegistry.map(({ id }) => id),
	): Promise<ImportResult> {
		const selected = new Set(sources);
		const active = sourceRegistry
			.filter(({ id }) => selected.has(id))
			.map(({ id, importer }) => ({ name: id, importer: new importer(this.fetch) }));
		if (!active.length) return { games: [], complete: true };
		const results = await Promise.allSettled(
			active.map(({ name, importer }) => withTimeout(importer.loadCatalogEntries(), name)),
		);
		const candidates: ImportedGame[] = [];
		let fulfilled = 0;
		for (const [index, result] of results.entries()) {
			const source = active[index].name;
			if (result.status === 'rejected') {
				console.warn(`[ImportedGames] "${source}" failed:`, result.reason);
				continue;
			}
			let accepted = 0;
			for (const game of result.value) {
				const name = game.name.replace(/,\s*webport\s*$/i, '');
				if (!name || isPlaceholderGameName(name)) continue;
				accepted++;
				candidates.push({ ...game, name, id: generateGameId(name), source });
			}
			if (result.value.length && !accepted) {
				console.warn(
					`[ImportedGames] "${source}" failed:`,
					new Error(`${source} catalog had no usable games`),
				);
				continue;
			}
			fulfilled++;
		}
		if (!fulfilled) {
			throw new Error('Imported game catalogs were unavailable');
		}
		return { games: dedupeGames(candidates), complete: fulfilled === results.length };
	}
}
