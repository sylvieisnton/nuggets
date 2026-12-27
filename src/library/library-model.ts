import {
	ALL_FOLDERS,
	UNCATEGORIZED,
	bookmarkFolderGroups,
	bookmarkFolders,
	childFolders,
	filterBookmarks,
	folderDepth,
	folderLineage,
	hasUncategorizedBookmarks,
	readBookmarkFolders,
	type Bookmark,
} from './bookmarks';
import type { BookmarkImportResult } from './bookmark-html';
import { bookmarkFilterSectionId, bookmarkFolderSectionId } from '../pages/sections';
import { sectionId } from '../pages/ui';
import type { Entry } from '../shared/storage';
import { parseHttpUrl } from '../shared/utils';

export type Library = 'bookmarks' | 'history' | 'downloads';

export type LibraryGroup = {
	title: string;
	section: string;
	rows: { entry: Entry; index: number }[];
};

export type FolderFilterModel = {
	selected: string;
	topLevel: string[];
	showUncategorized: boolean;
	lineage: string[];
	children: string[];
};

export type LibraryModel = {
	total: number;
	status?: string;
	folders?: FolderFilterModel;
	importResult?: BookmarkImportResult;
	empty?: { symbol: string; title: string };
	groups: LibraryGroup[];
};

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });

export function isFolderFilter(value: string): boolean {
	return value !== ALL_FOLDERS && value !== UNCATEGORIZED;
}

function groupByDay(entries: Entry[], page: 'history' | 'downloads') {
	const today = new Date();
	const yesterday = new Date();
	yesterday.setDate(today.getDate() - 1);
	const todayLabel = dayFormat.format(today);
	const yesterdayLabel = dayFormat.format(yesterday);
	const groups = new Map<string, Entry[]>();
	const older: Entry[] = [];
	for (const entry of entries) {
		const date = new Date(typeof entry.time === 'number' ? entry.time : NaN);
		if (!Number.isFinite(date.getTime())) {
			older.push(entry);
			continue;
		}
		const day = dayFormat.format(date);
		const label = day === todayLabel ? 'Today' : day === yesterdayLabel ? 'Yesterday' : day;
		if (!groups.has(label)) groups.set(label, []);
		groups.get(label)!.push(entry);
	}
	if (older.length) groups.set(page === 'downloads' ? 'Older downloads' : 'Older visits', older);
	return groups;
}

function emptyState(
	page: Library,
	total: number,
	query: string,
	folder: string,
): { symbol: string; title: string } {
	if (page === 'bookmarks' && !total) return { symbol: 'bookmark', title: 'No bookmarks yet' };
	if (page === 'bookmarks' && !query && folder !== ALL_FOLDERS) {
		return {
			symbol: 'folder',
			title:
				folder === UNCATEGORIZED
					? 'No uncategorized bookmarks'
					: 'No bookmarks in this folder',
		};
	}
	if (total) return { symbol: 'search', title: 'No matching results' };
	return page === 'history'
		? { symbol: 'history', title: 'No browsing history' }
		: { symbol: 'download', title: 'No downloads yet' };
}

function folderFilterModel(entries: Bookmark[], selected: string): FolderFilterModel {
	const folders = bookmarkFolders(entries, readBookmarkFolders());
	const inFolder = isFolderFilter(selected);
	return {
		selected,
		topLevel: folders.filter((folder) => folderDepth(folder) === 1),
		showUncategorized: hasUncategorizedBookmarks(entries),
		lineage: inFolder ? folderLineage(selected) : [],
		children: inFolder ? childFolders(selected, folders) : [],
	};
}

export function buildLibraryModel(
	page: Library,
	entries: Entry[],
	query: string,
	folder: string,
	importResult?: BookmarkImportResult,
): LibraryModel {
	const matches =
		page === 'bookmarks'
			? filterBookmarks(entries, query, folder)
			: entries.filter(({ title, url }) => `${title} ${url}`.toLowerCase().includes(query));
	const model: LibraryModel = {
		total: entries.length,
		status: query
			? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}`
			: undefined,
		folders: page === 'bookmarks' ? folderFilterModel(entries, folder) : undefined,
		importResult,
		groups: [],
	};
	if (!matches.length) {
		model.empty = emptyState(page, entries.length, query, folder);
		return model;
	}
	const rows = (group: Entry[]) =>
		group.map((entry) => ({
			entry,
			index: page === 'bookmarks' ? entries.findIndex((item) => item.url === entry.url) : -1,
		}));
	if (page === 'bookmarks') {
		model.groups = bookmarkFolderGroups(entries, query, folder).map((group) => {
			const title =
				group.folder ?? (folder === UNCATEGORIZED ? 'Uncategorized' : 'All bookmarks');
			return {
				title,
				section: group.folder
					? bookmarkFolderSectionId(group.folder)
					: bookmarkFilterSectionId(folder),
				rows: rows(group.bookmarks),
			};
		});
	} else {
		model.groups = Array.from(groupByDay(matches, page), ([title, group]) => ({
			title,
			section: sectionId(title),
			rows: rows(group),
		}));
	}
	return model;
}

function normalizeCaption(value: string) {
	const normalized = value.trim().toLowerCase();
	return normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
}

function hostnameCaption(url: string) {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return undefined;
	}
}

export function showUrlDetail(title: string, url: string): boolean {
	const label = normalizeCaption(title);
	if (!label) return false;
	if (label === normalizeCaption(url)) return false;
	const hostname = hostnameCaption(url);
	if (hostname && label === normalizeCaption(hostname)) return false;
	return true;
}

export function parseBookmarkAddress(text: string): URL | undefined {
	const value = text.trim();
	if (!value) return undefined;
	return parseHttpUrl(
		value.startsWith('//')
			? `https:${value}`
			: value.includes('://')
				? value
				: `https://${value}`,
	);
}
