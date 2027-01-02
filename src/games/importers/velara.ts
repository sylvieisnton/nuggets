import { readTags, type CatalogFetch } from '../types';
import { isHttpUrl } from '../../shared/utils';
import {
	catalogDescription,
	catalogName,
	proxyEngine,
	readCatalog,
	type CatalogGame,
} from './catalog';

const velaraUrl = 'https://velara.cc/';
export const catalogUrl = new URL(velaraUrl) + 'data/games.json';

export class VelaraGames {
	constructor(private readonly fetch: CatalogFetch) {}

	async loadCatalogEntries(): Promise<CatalogGame[]> {
		return readCatalog(this.fetch, {
			label: 'Velara',
			url: catalogUrl,
			toGame: (entry) => {
				const name = catalogName(entry.title);
				if (!name || typeof entry.location !== 'string' || !entry.location.trim())
					return undefined;
				const url = velaraUrl + entry.location;
				if (!isHttpUrl(url)) return undefined;
				const resolvedImage =
					typeof entry.image === 'string' ? velaraUrl + entry.image : '';
				return {
					name,
					image: entry.image && isHttpUrl(resolvedImage) ? resolvedImage : '',
					url,
					tags: readTags(entry.tags),
					engine: proxyEngine(entry.frameType),
					description: catalogDescription(entry.description),
				};
			},
		});
	}
}
