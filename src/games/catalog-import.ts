import { createCatalogFetch } from './catalog-fetch';
import { ImportedGames } from './importers';
import type { ImportedSource, WorkerReply } from './types';

export type CatalogRequest = {
	existingIds?: string[];
	sources?: readonly ImportedSource[];
	fallbacks?: Record<string, string>;
};

export async function importCatalog(
	request: CatalogRequest,
	fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>,
): Promise<WorkerReply> {
	try {
		const existingIds = new Set(request.existingIds);
		const catalog = new ImportedGames(createCatalogFetch(request.fallbacks, fetchImpl));
		const { games, complete } = await catalog.fetchGamesList(request.sources);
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
