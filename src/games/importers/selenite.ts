import { readTags, type CatalogFetch } from '../types';
import { isHttpUrl } from '../../shared/utils';
import {
	catalogDescription,
	catalogName,
	proxyEngine,
	readCatalog,
	type CatalogGame,
} from './catalog';

const seleniteUrl = 'https://selenite.cc/';
export const catalogUrl = new URL('resources/games.json', seleniteUrl).href;

export class SeleniteGames {
	constructor(private readonly fetch: CatalogFetch) {}

	async loadCatalogEntries(): Promise<CatalogGame[]> {
		return readCatalog(this.fetch, {
			label: 'Selenite',
			url: catalogUrl,
			toGame: (entry) => {
				const name = catalogName(entry.name);
				if (!name || typeof entry.directory !== 'string') return undefined;
				const directory = entry.directory.trim();
				if (!directory) return undefined;
				const url = `${seleniteUrl}resources/semag/${directory}/`;
				if (!isHttpUrl(url)) return undefined;
				const imageName = typeof entry.image === 'string' ? entry.image.trim() : '';
				const resolvedImage = imageName
					? `${seleniteUrl}resources/semag/${directory}/${imageName}`
					: '';
				return {
					name,
					image: isHttpUrl(resolvedImage) ? resolvedImage : '',
					url,
					tags: readTags(entry.tags),
					engine: proxyEngine(entry.frameType),
					description: catalogDescription(entry.description),
				};
			},
		});
	}
}
