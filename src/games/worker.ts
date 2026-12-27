import { createCatalogFetch } from './catalog-fetch';
import { ImportedGames } from './importers';
import type { ImportedSource, WorkerReply } from './types';

type CatalogRequest = {
	existingIds?: string[];
	sources?: readonly ImportedSource[];
	fallbacks?: Record<string, string>;
};

self.addEventListener('message', async (event: MessageEvent<CatalogRequest>) => {
	let reply: WorkerReply;
	try {
		const existingIds = new Set(event.data.existingIds);
		const catalog = new ImportedGames(createCatalogFetch(event.data.fallbacks));
		const { games, complete } = await catalog.fetchGamesList(event.data.sources);
		reply = {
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
		reply = { error: 'Imported game catalogs were unavailable' };
	}
	self.postMessage(reply);
});
