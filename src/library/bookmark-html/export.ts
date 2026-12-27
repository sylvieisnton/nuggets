import { bookmarkFolders, folderSegments, normalizeFolder, type Bookmark } from '../bookmarks';
import { bookmarksFilename } from './constants';
import { downloadFile, escapeHtml } from '../../shared/utils';

function escapeAttribute(value: string): string {
	return escapeHtml(value).replaceAll('\r', '&#13;').replaceAll('\n', '&#10;');
}

type ExportFolder = {
	name: string;
	children: Map<string, ExportFolder>;
	bookmarks: Bookmark[];
};

function addFolder(root: Map<string, ExportFolder>, folder: string): ExportFolder | undefined {
	const segments = folderSegments(folder);
	if (!segments.length) return undefined;
	let children = root;
	let node: ExportFolder | undefined;
	for (const segment of segments) {
		const key = segment.toLowerCase();
		let next = children.get(key);
		if (!next) {
			next = { name: segment, children: new Map(), bookmarks: [] };
			children.set(key, next);
		}
		node = next;
		children = next.children;
	}
	return node;
}

function entryDate(bookmark: Bookmark, now: number): number {
	const time =
		typeof bookmark.time === 'number' && Number.isFinite(bookmark.time) ? bookmark.time : now;
	return Math.floor(time / 1000);
}

export function renderBookmarksHtml(
	bookmarks: readonly Bookmark[],
	savedFolders: readonly string[] = [],
	now: number = Date.now(),
): string {
	const folderTree = new Map<string, ExportFolder>();
	for (const folder of bookmarkFolders(bookmarks, savedFolders)) addFolder(folderTree, folder);

	const rootBookmarks: Bookmark[] = [];
	for (const bookmark of bookmarks) {
		const folder = normalizeFolder(bookmark.folder);
		if (!folder) {
			rootBookmarks.push(bookmark);
			continue;
		}
		const leaf = addFolder(folderTree, folder);
		if (leaf) leaf.bookmarks.push(bookmark);
	}

	const lines: string[] = [
		'<!DOCTYPE NETSCAPE-Bookmark-file-1>',
		'<!-- This is an automatically generated file.',
		'     It will be read and overwritten.',
		'     DO NOT EDIT! -->',
		'<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
		'<TITLE>Bookmarks</TITLE>',
		'<H1>Bookmarks</H1>',
		'<DL><p>',
	];
	const nowSeconds = Math.floor(now / 1000);

	function renderBookmark(bookmark: Bookmark, depth: number) {
		const pad = '    '.repeat(depth);
		lines.push(
			`${pad}<DT><A HREF="${escapeAttribute(bookmark.url)}" ADD_DATE="${entryDate(bookmark, now)}">${escapeAttribute(bookmark.title)}</A>`,
		);
	}

	function renderFolder(folder: ExportFolder, depth: number) {
		const pad = '    '.repeat(depth);
		lines.push(`${pad}<DT><H3 ADD_DATE="${nowSeconds}">${escapeAttribute(folder.name)}</H3>`);
		lines.push(`${pad}<DL><p>`);
		for (const bookmark of folder.bookmarks) renderBookmark(bookmark, depth + 1);
		for (const child of folder.children.values()) renderFolder(child, depth + 1);
		lines.push(`${pad}</DL><p>`);
	}

	for (const bookmark of rootBookmarks) renderBookmark(bookmark, 1);
	for (const folder of folderTree.values()) renderFolder(folder, 1);
	lines.push('</DL><p>');
	return `${lines.join('\n')}\n`;
}

export function downloadBookmarksHtml(
	bookmarks: readonly Bookmark[],
	savedFolders: readonly string[] = [],
	filename = bookmarksFilename,
): void {
	const html = renderBookmarksHtml(bookmarks, savedFolders);
	downloadFile(html, filename, 'text/html;charset=utf-8');
}
