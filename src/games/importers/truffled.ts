import { type CatalogFetch } from '../types';
import { isHttpUrl, isRecord } from '../../shared/utils';
import {
	catalogDescription,
	catalogName,
	proxyEngine,
	readCatalog,
	type CatalogGame,
} from './catalog';

const truffledUrl = 'https://truffled.lol/';
export const catalogUrl = new URL('js/json/g.json', truffledUrl).href;

export class TruffledGames {
	constructor(private readonly fetch: CatalogFetch) {}

	async loadCatalogEntries(): Promise<CatalogGame[]> {
		return readCatalog(this.fetch, {
			label: 'Truffled',
			url: catalogUrl,
			entries: (data) => {
				if (!isRecord(data) || (data.games !== undefined && !Array.isArray(data.games))) {
					return undefined;
				}
				return data.games ?? [];
			},
			toGame: (entry) => {
				const name = catalogName(entry.name);
				if (!name || typeof entry.url !== 'string' || !entry.url.trim()) return undefined;
				const url = truffledUrl + entry.url;
				if (!isHttpUrl(url)) return undefined;
				const resolvedImage =
					typeof entry.thumbnail === 'string' ? truffledUrl + entry.thumbnail : '';
				return {
					name,
					image: entry.thumbnail && isHttpUrl(resolvedImage) ? resolvedImage : '',
					url,
					tags: [],
					engine: proxyEngine(entry.frameType),
					description: catalogDescription(entry.description),
				};
			},
		});
	}
}
