import type { Bookmark } from '../../library/bookmarks';
import type { CompactGame } from '../../games/types';
import { internalUrl, routeKeys, routes, type Route } from '../../pages/routes';
import type { Entry } from '../../shared/storage';
import type { PaletteItem, PaletteTab } from './types';

export function tabPaletteItems(tabs: readonly PaletteTab[]): PaletteItem[] {
	return tabs.map((tab, index) => {
		const status = [tab.private ? 'Private tab' : '', tab.active ? 'Current tab' : '']
			.filter(Boolean)
			.join(' · ');
		const subtitle = status
			? `${status}${tab.url ? ` · ${tab.url}` : ''}`
			: tab.url || undefined;
		return {
			id: `tab:${index}:${tab.url}`,
			type: 'tab',
			title: tab.title || tab.url || 'New Tab',
			subtitle,
			keywords: [
				'tab',
				tab.url,
				...(tab.active ? ['current', 'active'] : []),
				...(tab.private ? ['private', 'incognito'] : []),
			],
			icon: 'window',
			penalty: tab.active || !tab.url ? 200 : 0,
			run: tab.select,
		};
	});
}

export function bookmarkPaletteItems(
	bookmarks: readonly Bookmark[],
	open: (url: string) => void,
): PaletteItem[] {
	return bookmarks.map((bookmark, index) => ({
		id: `bookmark:${index}:${bookmark.url}`,
		type: 'bookmark',
		title: bookmark.title || bookmark.url,
		subtitle: bookmark.folder ? `${bookmark.folder} · ${bookmark.url}` : bookmark.url,
		keywords: ['bookmark', bookmark.url, bookmark.folder ?? ''],
		icon: 'bookmark',
		run: () => open(bookmark.url),
	}));
}

export function historyPaletteItems(
	entries: readonly Entry[],
	open: (url: string) => void,
): PaletteItem[] {
	return entries.map((entry, index) => ({
		id: `history:${index}:${entry.url}`,
		type: 'history',
		title: entry.title || entry.url,
		subtitle: entry.url,
		keywords: ['history', entry.url],
		icon: 'history',
		run: () => open(entry.url),
	}));
}

export function gamePaletteItems(
	games: readonly CompactGame[] | null | undefined,
	launch: (game: CompactGame) => void,
): PaletteItem[] {
	return (games ?? []).map((game) => ({
		id: `game:${game.id}`,
		type: 'game',
		title: game.name,
		subtitle: game.tags.length ? game.tags.join(', ') : game.source,
		keywords: ['game', 'games', game.url, game.source, ...game.tags],
		icon: 'gamepad',
		art: { image: game.image, url: game.url },
		run: () => launch(game),
	}));
}

export function pagePaletteItems(open: (route: Route) => void): PaletteItem[] {
	return routeKeys.map((route) => ({
		id: `page:${route}`,
		type: 'page',
		title: routes[route].title,
		subtitle: internalUrl(route),
		keywords: ['page', 'nuggets', internalUrl(route), route, ...routes[route].keywords],
		icon: routes[route].icon,
		run: () => open(route),
	}));
}
