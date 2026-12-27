import type { Bookmark } from '../bookmarks';

export const bookmarksFilename = 'nuggets-bookmarks.html';

export const maxBookmarkHtmlBytes = 5 * 1024 * 1024;

export const maxBookmarkHtmlSizeLabel = '5 MB';

export const maxImportedBookmarks = 5000;

export const bookmarkExportGuide: readonly { browser: string; steps: string }[] = [
	{
		browser: 'Chrome',
		steps: 'Bookmark manager (chrome://bookmarks) → ⋮ menu → Export bookmarks',
	},
	{ browser: 'Edge', steps: 'Favorites (edge://favorites) → ⋯ menu → Export favorites' },
	{
		browser: 'Firefox',
		steps: 'Library (Ctrl+Shift+O) → Import and Backup → Export Bookmarks to HTML...',
	},
	{ browser: 'Safari', steps: 'File → Export → Bookmarks...' },
];

export type ParsedBookmarkFile = {
	bookmarks: Bookmark[];
	folders: string[];
	unsupported: number;
	total: number;
};

export type BookmarkImportSummary = {
	total: number;
	added: number;
	duplicates: number;
	unsupported: number;
	limited: number;
	folders: string[];
};

export type BookmarkImportResult = {
	ok: boolean;
	message: string;
	summary: BookmarkImportSummary;
};

export function emptyBookmarkImportSummary(): BookmarkImportSummary {
	return { total: 0, added: 0, duplicates: 0, unsupported: 0, limited: 0, folders: [] };
}
