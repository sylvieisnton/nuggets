import {
	bookmarkFoldersKey,
	normalizeFolders,
	readBookmarkFolders,
	readBookmarks,
	writeBookmarkFolders,
	writeBookmarks,
	type Bookmark,
} from '../bookmarks';
import { storage } from '../../shared/storage';
import {
	maxBookmarkHtmlBytes,
	maxBookmarkHtmlSizeLabel,
	maxImportedBookmarks,
	emptyBookmarkImportSummary,
	type BookmarkImportResult,
	type BookmarkImportSummary,
	type ParsedBookmarkFile,
} from './constants';
import { parseBookmarksHtml } from './parse';
import { errorMessage } from '../../shared/utils';

function bookmarkKey(value: string): string {
	try {
		return new URL(value.trim()).href;
	} catch {
		return value.trim();
	}
}

export function mergeImportedBookmarks(
	existing: readonly Bookmark[],
	parsed: ParsedBookmarkFile,
	savedFolders: readonly string[] = [],
): {
	bookmarks: Bookmark[];
	added: Bookmark[];
	duplicates: number;
	limited: number;
	folders: string[];
} {
	const seen = new Set(existing.map((bookmark) => bookmarkKey(bookmark.url)));
	const added: Bookmark[] = [];
	let duplicates = 0;
	let limited = 0;

	for (const bookmark of parsed.bookmarks) {
		const key = bookmarkKey(bookmark.url);
		if (seen.has(key)) {
			duplicates++;
			continue;
		}
		if (added.length >= maxImportedBookmarks) {
			limited++;
			continue;
		}
		seen.add(key);
		added.push(bookmark);
	}

	const folders = normalizeFolders([
		...savedFolders,
		...existing.map((bookmark) => bookmark.folder),
		...parsed.folders,
		...parsed.bookmarks.map((bookmark) => bookmark.folder),
	]);

	return { bookmarks: [...existing, ...added], added, duplicates, limited, folders };
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
	return count === 1 ? singular : pluralForm;
}

export function summarizeBookmarkImport(summary: BookmarkImportSummary): string {
	if (summary.total === 0) return 'No bookmarks were found in that file.';
	const parts: string[] = [];
	if (summary.added > 0) {
		parts.push(`Imported ${summary.added} ${plural(summary.added, 'bookmark')}.`);
	} else {
		parts.push('No new bookmarks were added.');
	}
	if (summary.duplicates > 0) {
		parts.push(`Skipped ${summary.duplicates} ${plural(summary.duplicates, 'duplicate')}.`);
	}
	if (summary.unsupported > 0) {
		parts.push(
			`Skipped ${summary.unsupported} ${plural(summary.unsupported, 'unsupported link')}.`,
		);
	}
	if (summary.limited > 0) {
		parts.push(
			`Skipped ${summary.limited} ${plural(summary.limited, 'link')} after the ${maxImportedBookmarks}-bookmark limit.`,
		);
	}
	return parts.join(' ');
}

export function bookmarkFileTooLargeResult(): BookmarkImportResult {
	return {
		ok: false,
		message: `That file is too large. Bookmark files must be ${maxBookmarkHtmlSizeLabel} or smaller.`,
		summary: emptyBookmarkImportSummary(),
	};
}

export function importBookmarksHtml(html: string): BookmarkImportResult {
	const bytes = new TextEncoder().encode(html).length;
	if (bytes > maxBookmarkHtmlBytes) return bookmarkFileTooLargeResult();

	let parsed: ParsedBookmarkFile;
	try {
		parsed = parseBookmarksHtml(html);
	} catch (error) {
		return {
			ok: false,
			message: `Could not read bookmarks from that file: ${errorMessage(error)}`,
			summary: emptyBookmarkImportSummary(),
		};
	}

	const existing = readBookmarks();
	const savedFolders = readBookmarkFolders();
	const merged = mergeImportedBookmarks(existing, parsed, savedFolders);
	const summary: BookmarkImportSummary = {
		total: parsed.total,
		added: merged.added.length,
		duplicates: merged.duplicates,
		unsupported: parsed.unsupported,
		limited: merged.limited,
		folders: merged.folders,
	};

	const previousBookmarks = storage.bookmarks;
	const previousFolders = storage[bookmarkFoldersKey];
	try {
		writeBookmarks(merged.bookmarks);
		writeBookmarkFolders(merged.folders);
	} catch (error) {
		try {
			if (previousBookmarks === undefined) delete storage.bookmarks;
			else storage.bookmarks = previousBookmarks;
		} catch {}
		try {
			if (previousFolders === undefined) delete storage[bookmarkFoldersKey];
			else storage[bookmarkFoldersKey] = previousFolders;
		} catch {}
		return {
			ok: false,
			message: `Could not save imported bookmarks: ${errorMessage(error)}`,
			summary,
		};
	}

	return { ok: true, message: summarizeBookmarkImport(summary), summary };
}
