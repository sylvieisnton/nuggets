import {
	ALL_FOLDERS,
	UNCATEGORIZED,
	bookmarkFolders,
	folderLeaf,
	folderSegments,
	hasUncategorizedBookmarks,
	normalizeFolder,
	type Bookmark,
} from '../library/bookmarks';
import {
	favoritesCategoryId,
	gameCategories,
	personalCategories,
	recentCategoryId,
} from '../games/categories';
import { sectionId } from './ui';
import { pageDefinition, routeKeys, type Route } from './routes';

export type PageSection = {
	id: string;
	label: string;
	depth?: number;
	path?: string;
};

export const bookmarkAllSectionId = 'all';
export const bookmarkUncategorizedSectionId = 'uncategorized';
const bookmarkFolderPrefix = 'folder:';

export function bookmarkFolderSectionId(folder: string): string {
	const normalized = normalizeFolder(folder);
	return `${bookmarkFolderPrefix}${normalized ? normalized.toLowerCase() : ''}`;
}

export function bookmarkFilterSectionId(filter: string): string {
	if (!filter || filter === ALL_FOLDERS) return bookmarkAllSectionId;
	if (filter === UNCATEGORIZED) return bookmarkUncategorizedSectionId;
	return bookmarkFolderSectionId(filter);
}

export function bookmarkSectionFilter(id: string): string {
	if (id === bookmarkAllSectionId) return ALL_FOLDERS;
	if (id === bookmarkUncategorizedSectionId) return UNCATEGORIZED;
	if (id.startsWith(bookmarkFolderPrefix)) {
		const folder = normalizeFolder(id.slice(bookmarkFolderPrefix.length));
		if (folder) return folder;
	}
	return ALL_FOLDERS;
}

export function bookmarkSections(
	bookmarks: readonly Bookmark[],
	savedFolders: readonly string[] = [],
): PageSection[] {
	const folders = bookmarkFolders(bookmarks, savedFolders);
	if (!folders.length) return [];
	const sections: PageSection[] = [{ id: bookmarkAllSectionId, label: 'All' }];
	for (const folder of folders) {
		const depth = folderSegments(folder).length;
		sections.push({
			id: bookmarkFolderSectionId(folder),
			label: folderLeaf(folder) ?? folder,
			depth,
			path: folder,
		});
	}
	if (hasUncategorizedBookmarks(bookmarks)) {
		sections.push({ id: bookmarkUncategorizedSectionId, label: 'Uncategorized' });
	}
	return sections;
}

function cardSections(route: Route): PageSection[] {
	return Object.values(pageDefinition(route).cards ?? {}).map((label) => ({
		id: sectionId(label),
		label,
	}));
}

export const pageSections: Partial<Record<Route, readonly PageSection[]>> = {
	...Object.fromEntries(
		routeKeys
			.filter((route) => pageDefinition(route).cards)
			.map((route) => [route, cardSections(route)]),
	),
	games: [
		...gameCategories,
		...Object.values(personalCategories).filter(
			({ id }) => id === favoritesCategoryId || id === recentCategoryId,
		),
	].map(({ id, label }) => ({ id, label })),
};
