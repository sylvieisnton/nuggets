import { readTags, type CatalogFetch } from '../types';
import { isHttpUrl } from '../../shared/utils';
import { catalogName, readCatalog, type CatalogGame } from './catalog';

export const catalogUrl =
	'https://raw.githubusercontent.com/DogeNetwork/v5-assets/refs/heads/main/games.json';
const assetBase = 'https://raw.githubusercontent.com/DogeNetwork/v5-assets/refs/heads/main';

function pickAsset(assets: unknown): string | undefined {
	if (!Array.isArray(assets)) return undefined;
	const paths = assets.filter((path): path is string => typeof path === 'string' && path !== '');
	return paths.find((path) => path.endsWith('.webp')) ?? paths[0];
}

export class DogeUBGames {
	constructor(private readonly fetch: CatalogFetch) {}

	async loadCatalogEntries(): Promise<CatalogGame[]> {
		return readCatalog(this.fetch, {
			label: 'DogeUB',
			url: catalogUrl,
			toGame: (entry) => {
				const name = catalogName(entry.appName);
				if (!name || !isHttpUrl(entry.url)) return undefined;
				const asset = pickAsset(entry.Asset);
				if (!asset) return undefined;
				const image = assetBase + asset.replace(/^\/assets/, '');
				if (!isHttpUrl(image)) return undefined;
				const frameType = entry.Type === 'html5' ? 'iframe' : 'proxy';
				return {
					name,
					image,
					url: entry.url,
					tags: [...readTags(entry.Category), ...readTags(entry.Tag)].map((tag) =>
						tag.toLowerCase(),
					),
					engine: frameType,
					description: typeof entry.desc === 'string' ? entry.desc : '',
				};
			},
		});
	}
}
