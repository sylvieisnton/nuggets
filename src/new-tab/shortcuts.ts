import { internalUrl, routes } from '../pages/routes';
import type { Entry } from '../shared/storage';

export const legacyGamesUrl = 'https://gointospace.app/';

export const defaultShortcuts: Entry[] = [
	{ title: 'YouTube', url: 'https://youtube.com/' },
	{ title: 'ChatGPT', url: 'https://chatgpt.com/' },
	{ title: 'Instagram', url: 'https://instagram.com/' },
	{ title: routes.games.title, url: internalUrl('games') },
];

function isLegacyGamesUrl(url: string): boolean {
	return url === legacyGamesUrl || url === legacyGamesUrl.slice(0, -1);
}

export function migrateShortcuts(entries: Entry[]): Entry[] {
	if (!entries.some((entry) => isLegacyGamesUrl(entry.url))) return entries;
	return entries.map((entry) =>
		isLegacyGamesUrl(entry.url)
			? { ...entry, title: entry.title || routes.games.title, url: internalUrl('games') }
			: entry,
	);
}
