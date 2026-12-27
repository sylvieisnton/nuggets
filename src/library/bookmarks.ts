import { readEntries, storage, writeEntries, type Entry } from '../shared/storage';

export type Bookmark = Entry & { folder?: string };

export const ALL_FOLDERS = '\u0000all';

export const UNCATEGORIZED = '\u0000uncategorized';

export const MAX_FOLDER_LENGTH = 40;

export const MAX_FOLDER_DEPTH = 8;

export const bookmarkFolderSeparator = ' / ';

export const MAX_FOLDER_PATH_LENGTH =
	MAX_FOLDER_LENGTH * MAX_FOLDER_DEPTH + bookmarkFolderSeparator.length * (MAX_FOLDER_DEPTH - 1);

export const bookmarkFoldersKey = 'bookmarkFolders';

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const PNG_FAVICON = /^data:image\/png(?:[;,]|$)/i;
const FOLDER_SEPARATOR = /\s+\/\s+/;
const FOLDER_SEPARATOR_ALL = /\s+\/\s+/g;

function cleanFolderSegment(value: string): string {
	return value.replace(FOLDER_SEPARATOR_ALL, '/').trim().slice(0, MAX_FOLDER_LENGTH).trim();
}

export function joinFolderPath(segments: readonly string[]): string | undefined {
	const clean = segments.map(cleanFolderSegment).filter(Boolean).slice(0, MAX_FOLDER_DEPTH);
	return clean.length ? clean.join(bookmarkFolderSeparator) : undefined;
}

export function normalizeFolder(value: unknown): string | undefined {
	if (typeof value !== 'string' || CONTROL_CHARS.test(value)) return undefined;
	const segments = value.split(FOLDER_SEPARATOR);
	return joinFolderPath(segments);
}

export function folderSegments(value: unknown): string[] {
	const folder = normalizeFolder(value);
	return folder ? folder.split(bookmarkFolderSeparator) : [];
}

export function folderDepth(value: unknown): number {
	return folderSegments(value).length;
}

export function folderLeaf(value: unknown): string | undefined {
	const segments = folderSegments(value);
	return segments[segments.length - 1];
}

export function folderParent(value: unknown): string | undefined {
	const segments = folderSegments(value);
	return segments.length > 1 ? segments.slice(0, -1).join(bookmarkFolderSeparator) : undefined;
}

export function folderLineage(value: unknown): string[] {
	const segments = folderSegments(value);
	return segments.map((_, index) => segments.slice(0, index + 1).join(bookmarkFolderSeparator));
}

export function isFolderWithin(folder: unknown, ancestor: unknown): boolean {
	const child = normalizeFolder(folder)?.toLowerCase();
	const parent = normalizeFolder(ancestor)?.toLowerCase();
	if (!child || !parent) return false;
	return child === parent || child.startsWith(`${parent}${bookmarkFolderSeparator}`);
}

export function childFolders(parent: unknown, folders: readonly string[]): string[] {
	const normalized = normalizeFolder(parent);
	if (!normalized) return [];
	const depth = folderDepth(normalized) + 1;
	return folders.filter(
		(folder) => folderDepth(folder) === depth && isFolderWithin(folder, normalized),
	);
}

function compareFolders(a: string, b: string): number {
	const left = a.split(bookmarkFolderSeparator);
	const right = b.split(bookmarkFolderSeparator);
	const length = Math.min(left.length, right.length);
	for (let index = 0; index < length; index++) {
		const diff = left[index].localeCompare(right[index]);
		if (diff !== 0) return diff;
	}
	return left.length - right.length;
}

export function reconcileBookmarkEntry(entry: unknown): Bookmark | undefined {
	if (!entry || typeof entry !== 'object') return undefined;
	const candidate = entry as Record<string, unknown>;
	if (typeof candidate.title !== 'string' || typeof candidate.url !== 'string') return undefined;
	const url = candidate.url.trim();
	if (!url) return undefined;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return undefined;
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
	const bookmark: Bookmark = { url, title: candidate.title };
	if (typeof candidate.time === 'number' && Number.isFinite(candidate.time)) {
		bookmark.time = candidate.time;
	}
	if (typeof candidate.favicon === 'string' && PNG_FAVICON.test(candidate.favicon)) {
		bookmark.favicon = candidate.favicon;
	}
	const folder = normalizeFolder(candidate.folder);
	if (folder !== undefined) bookmark.folder = folder;
	return bookmark;
}

export function readBookmarks(): Bookmark[] {
	return readEntries('bookmarks').flatMap((entry) => {
		const bookmark = reconcileBookmarkEntry(entry);
		return bookmark ? [bookmark] : [];
	});
}

export function writeBookmarks(bookmarks: readonly unknown[]): Bookmark[] {
	const valid = bookmarks.flatMap((entry) => {
		const bookmark = reconcileBookmarkEntry(entry);
		return bookmark ? [bookmark] : [];
	});
	writeEntries('bookmarks', valid);
	return valid;
}

export function normalizeFolders(values: readonly unknown[]): string[] {
	const folders = new Map<string, string>();
	for (const value of values) {
		for (const path of folderLineage(value)) {
			const key = path.toLowerCase();
			if (!folders.has(key)) folders.set(key, path);
		}
	}
	return [...folders.entries()]
		.sort(([a], [b]) => compareFolders(a, b))
		.map(([, folder]) => folder);
}

export function readBookmarkFolders(): string[] {
	try {
		const parsed: unknown = JSON.parse(storage[bookmarkFoldersKey] ?? 'null');
		if (!Array.isArray(parsed)) return [];
		return normalizeFolders(parsed);
	} catch {
		return [];
	}
}

export function writeBookmarkFolders(folders: readonly unknown[]): string[] {
	const normalized = normalizeFolders(folders);
	storage[bookmarkFoldersKey] = JSON.stringify(normalized);
	return normalized;
}

function canonicalFolder(folder: string, saved: readonly string[]): string {
	const byKey = new Map(saved.map((name) => [name.toLowerCase(), name]));
	const segments = folderSegments(folder);
	return segments
		.map((segment, index) => {
			const path = segments.slice(0, index + 1).join(bookmarkFolderSeparator);
			const existing = byKey.get(path.toLowerCase());
			return existing ? folderSegments(existing)[index] : segment;
		})
		.join(bookmarkFolderSeparator);
}

export function addBookmarkFolder(value: unknown): string | undefined {
	const folder = normalizeFolder(value);
	if (!folder) return undefined;
	const saved = readBookmarkFolders();
	const existing = saved.find((name) => name.toLowerCase() === folder.toLowerCase());
	if (existing) return existing;
	const canonical = canonicalFolder(folder, saved);
	const written = writeBookmarkFolders([...saved, canonical]);
	return written.find((name) => name.toLowerCase() === folder.toLowerCase()) ?? canonical;
}

export function bookmarkFolders(
	bookmarks: readonly Bookmark[],
	savedFolders: readonly string[] = [],
): string[] {
	return normalizeFolders([...savedFolders, ...bookmarks.map((bookmark) => bookmark.folder)]);
}

export function hasUncategorizedBookmarks(bookmarks: readonly Bookmark[]): boolean {
	return bookmarks.some((bookmark) => normalizeFolder(bookmark.folder) === undefined);
}

export function resolveFolderFilter(
	bookmarks: readonly Bookmark[],
	folder?: string,
	savedFolders: readonly string[] = [],
): string {
	if (!folder || folder === ALL_FOLDERS) return ALL_FOLDERS;
	if (folder === UNCATEGORIZED) {
		return hasUncategorizedBookmarks(bookmarks) ? UNCATEGORIZED : ALL_FOLDERS;
	}
	const needle = (normalizeFolder(folder) ?? folder).toLowerCase();
	const match = bookmarkFolders(bookmarks, savedFolders).find(
		(name) => name.toLowerCase() === needle,
	);
	return match ?? ALL_FOLDERS;
}

export function filterBookmarks(
	bookmarks: readonly Bookmark[],
	query: string,
	folder?: string,
): Bookmark[] {
	const needle = query.trim().toLowerCase();
	const selected = !folder || folder === ALL_FOLDERS ? undefined : folder;
	return bookmarks.filter((bookmark) => {
		if (selected !== undefined) {
			const bookmarkFolder = normalizeFolder(bookmark.folder);
			if (selected === UNCATEGORIZED) {
				if (bookmarkFolder !== undefined) return false;
			} else if (bookmarkFolder === undefined || !isFolderWithin(bookmarkFolder, selected)) {
				return false;
			}
		}
		if (!needle) return true;
		return `${bookmark.title} ${bookmark.url}`.toLowerCase().includes(needle);
	});
}

type BookmarkGroup = { folder: string | undefined; bookmarks: Bookmark[] };

export function bookmarkFolderGroups(
	bookmarks: readonly Bookmark[],
	query: string,
	folder?: string,
): BookmarkGroup[] {
	const matches = filterBookmarks(bookmarks, query, folder);
	if (!matches.length) return [];
	if (!folder || folder === ALL_FOLDERS || folder === UNCATEGORIZED) {
		return [{ folder: undefined, bookmarks: matches }];
	}
	const selected = normalizeFolder(folder);
	if (!selected) return [{ folder: undefined, bookmarks: matches }];
	const paths = bookmarkFolders(bookmarks).filter((path) => isFolderWithin(path, selected));
	const groups = new Map(paths.map((path) => [path.toLowerCase(), [] as Bookmark[]]));
	groups.set(selected.toLowerCase(), groups.get(selected.toLowerCase()) ?? []);
	for (const bookmark of matches) {
		const bookmarkFolder = normalizeFolder(bookmark.folder);
		if (!bookmarkFolder) continue;
		const list = groups.get(bookmarkFolder.toLowerCase());
		if (list) list.push(bookmark);
	}
	const ordered = [
		selected,
		...paths.filter((path) => path.toLowerCase() !== selected.toLowerCase()),
	];
	return ordered
		.map((path) => ({ folder: path, bookmarks: groups.get(path.toLowerCase()) ?? [] }))
		.filter((group) => group.bookmarks.length > 0);
}

export function groupBookmarks(bookmarks: readonly Bookmark[]): BookmarkGroup[] {
	const folders = bookmarkFolders(bookmarks);
	const groups = new Map<string, Bookmark[]>();
	const uncategorized: Bookmark[] = [];
	for (const bookmark of bookmarks) {
		const folder = normalizeFolder(bookmark.folder);
		if (!folder) {
			uncategorized.push(bookmark);
			continue;
		}
		const key = folder.toLowerCase();
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key)!.push(bookmark);
	}
	const result: BookmarkGroup[] = [];
	for (const folder of folders) {
		const list = groups.get(folder.toLowerCase());
		if (list?.length) result.push({ folder, bookmarks: list });
	}
	if (uncategorized.length) result.push({ folder: undefined, bookmarks: uncategorized });
	return result;
}

export function reorderBookmark(
	bookmarks: readonly Bookmark[],
	fromIndex: number,
	toIndex: number,
): Bookmark[] {
	const next = [...bookmarks];
	if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)) return next;
	if (fromIndex < 0 || fromIndex >= next.length) return next;
	if (toIndex < 0 || toIndex >= next.length || fromIndex === toIndex) return next;
	const [item] = next.splice(fromIndex, 1);
	next.splice(toIndex, 0, item);
	return next;
}

export function moveBookmark(
	bookmarks: readonly Bookmark[],
	url: string,
	offset: number,
): Bookmark[] {
	const next = [...bookmarks];
	if (!Number.isInteger(offset)) return next;
	const from = next.findIndex((bookmark) => bookmark.url === url);
	if (from === -1) return next;
	const to = from + offset;
	if (to < 0 || to >= next.length || to === from) return next;
	return reorderBookmark(next, from, to);
}
