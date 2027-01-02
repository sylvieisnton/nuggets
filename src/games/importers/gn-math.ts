import { readTags, type CatalogFetch } from '../types';
import { isHttpUrl } from '../../shared/utils';
import { catalogDescription, catalogName, readCatalog, type CatalogGame } from './catalog';

export const catalogUrl = 'https://raw.githubusercontent.com/gn-math/assets/main/zones.json';
const htmlUrl = 'https://raw.githubusercontent.com/gn-math/html/main';
const coverUrl = 'https://raw.githubusercontent.com/gn-math/covers/main';

function resolveCatalogUrl(url: string): string {
	return url.replaceAll('{HTML_URL}', htmlUrl).replaceAll('{COVER_URL}', coverUrl);
}

export class GnMathGames {
	constructor(private readonly fetch: CatalogFetch) {}

	async loadCatalogEntries(): Promise<CatalogGame[]> {
		return readCatalog(this.fetch, {
			label: 'GN-Math',
			url: catalogUrl,
			toGame: (entry) => {
				const name = catalogName(entry.name);
				if (entry.id === -1 || !name || typeof entry.url !== 'string') return undefined;
				const url = resolveCatalogUrl(entry.url);
				if (!isHttpUrl(url)) return undefined;
				const cover =
					typeof entry.cover === 'string' && entry.cover
						? entry.cover
						: `{COVER_URL}/${entry.id}.png`;
				const resolvedCover = resolveCatalogUrl(cover);
				const tags = readTags(entry.special ?? entry.tags);
				if (entry.featured === true) tags.push('popular');
				return {
					name,
					image: isHttpUrl(resolvedCover) ? resolvedCover : '',
					url,
					tags,
					engine: 'iframe',
					description: catalogDescription(entry.description),
				};
			},
		});
	}
}
