import { createCatalogFetch } from './catalog-fetch';
import { ImportedGames } from './importers';
import type { ImportedSource, WorkerReply } from './types';

export type CatalogRequest = {
	existingIds?: string[];
	sources?: readonly ImportedSource[];
	fallbacks?: Record<string, string>;
	catalogs?: Record<string, string>;
};

export async function importCatalog(
	request: CatalogRequest,
	fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>,
): Promise<WorkerReply> {
	try {
		const existingIds = new Set(request.existingIds);
		const catalogs = request.catalogs;
		const fetchCatalog = (input: string, init?: RequestInit) => {
			if (catalogs && Object.hasOwn(catalogs, input)) {
				const text = catalogs[input];
				if (text !== undefined) return Promise.resolve(new Response(text));
			}
			return fetchImpl ? fetchImpl(input, init) : fetch(input, init);
		};
		const catalog = new ImportedGames(createCatalogFetch(request.fallbacks, fetchCatalog));
		const { games, complete } = await catalog.loadCatalogEntries(request.sources);
		return {
			games: games
				.filter((game) => !existingIds.has(game.id))
				.map(({ id, name, url, tags, source, image }) => ({
					id,
					name,
					url,
					tags,
					source,
					image,
				})),
			complete,
		};
	} catch {
		return { error: 'Imported game catalogs were unavailable' };
	}
}
