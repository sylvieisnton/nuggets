import { isPlaceholderGameName, type CatalogFetch, type GameMetadata } from '../types';
import { isRecord } from '../../shared/utils';

export type CatalogGame = GameMetadata & { tags: string[]; image: string };

type CatalogSource = {
	label: string;
	url: string;
	entries?: (data: unknown) => unknown[] | undefined;
	toGame: (entry: Record<string, unknown>) => CatalogGame | undefined;
};

export function catalogName(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const name = value.trim();
	return name && !isPlaceholderGameName(name) ? name : undefined;
}

export function proxyEngine(frameType: unknown): string {
	return typeof frameType === 'string' && frameType && frameType !== 'iframe'
		? frameType
		: 'proxy';
}

export function catalogDescription(value: unknown): string | null {
	return typeof value === 'string' ? value || null : null;
}

function arrayEntries(data: unknown): unknown[] | undefined {
	return Array.isArray(data) ? data : undefined;
}

export async function readCatalog(
	fetch: CatalogFetch,
	{ label, url, entries = arrayEntries, toGame }: CatalogSource,
): Promise<CatalogGame[]> {
	let data: unknown;
	try {
		data = JSON.parse(await fetch(url));
	} catch {
		throw new Error(`Invalid ${label} catalog`);
	}
	const list = entries(data);
	if (!list) throw new Error(`Invalid ${label} catalog`);
	const games = list.flatMap((entry) => {
		const game = isRecord(entry) ? toGame(entry) : undefined;
		return game ? [game] : [];
	});
	if (list.length && !games.length) throw new Error(`${label} catalog had no usable games`);
	return games.sort((a, b) => a.name.localeCompare(b.name));
}
