import {
	MAX_FOLDER_DEPTH,
	MAX_FOLDER_LENGTH,
	bookmarkFolderSeparator,
	folderLineage,
	joinFolderPath,
	type Bookmark,
} from '../bookmarks';
import type { ParsedBookmarkFile } from './constants';

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function elementTag(element: Element): string {
	return (element.tagName || element.localName || '').toUpperCase();
}

function cleanText(value: string): string {
	return value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

const maxBookmarkAddedDateSeconds = 253402300799;

export function parseBookmarkAddedTime(value: string | null | undefined): number | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	if (!/^\d+$/.test(trimmed)) return undefined;
	const seconds = Number(trimmed);
	if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > maxBookmarkAddedDateSeconds) {
		return undefined;
	}
	return seconds * 1000;
}

function createFolderNamer(): (segments: readonly string[]) => string | undefined {
	const byPath = new Map<string, string>();
	const assigned = new Map<string, string>();
	const used = new Map<string, Set<string>>();
	return (segments) => {
		const clean = segments
			.map((segment) => segment.trim())
			.filter(Boolean)
			.slice(0, MAX_FOLDER_DEPTH);
		if (!clean.length) return undefined;
		const pathKey = clean.join('\u0000').toLowerCase();
		const existing = byPath.get(pathKey);
		if (existing) return existing;
		const stored: string[] = [];
		for (const raw of clean) {
			const parent = stored.join(bookmarkFolderSeparator);
			const parentKey = parent.toLowerCase();
			const base = joinFolderPath([raw]);
			if (!base) continue;
			const rawKey = `${parentKey}\u0000${raw.toLowerCase()}`;
			let leaf = assigned.get(rawKey);
			if (!leaf) {
				const taken = used.get(parentKey) ?? new Set<string>();
				used.set(parentKey, taken);
				leaf = base;
				let attempt = 1;
				while (taken.has(leaf.toLowerCase())) {
					attempt++;
					const marker = ` (${attempt})`;
					leaf = `${base.slice(0, Math.max(0, MAX_FOLDER_LENGTH - marker.length)).trimEnd()}${marker}`;
				}
				taken.add(leaf.toLowerCase());
				assigned.set(rawKey, leaf);
			}
			stored.push(leaf);
		}
		const folder = stored.length ? stored.join(bookmarkFolderSeparator) : undefined;
		if (folder) byPath.set(pathKey, folder);
		return folder;
	};
}

function normalizeImportedUrl(value: string): { url: string; hostname: string } | undefined {
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return undefined;
	}
	if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
		return undefined;
	}
	return { url: parsed.href, hostname: parsed.hostname };
}

export function parseBookmarkDocument(doc: Document): ParsedBookmarkFile {
	const root = doc.body ?? doc.documentElement;
	const bookmarks: Bookmark[] = [];
	const folders: string[] = [];
	const seenFolders = new Set<string>();
	let unsupported = 0;
	let total = 0;

	if (!root) return { bookmarks, folders, unsupported, total };

	const folderStack: string[][] = [];
	let pendingFolder: string | undefined;
	const folderForSegments = createFolderNamer();

	type Frame = { element: Element; leaving: boolean };
	const frames: Frame[] = [{ element: root, leaving: false }];

	while (frames.length) {
		const frame = frames.pop()!;
		const element = frame.element;
		const tag = elementTag(element);

		if (frame.leaving) {
			if (tag === 'DL') {
				folderStack.pop();
				pendingFolder = undefined;
			}
			continue;
		}

		if (tag === 'H3') {
			const text = cleanText(element.textContent ?? '');
			if (text) pendingFolder = text;
			continue;
		}

		if (tag === 'DL') {
			const parent = folderStack[folderStack.length - 1] ?? [];
			const next = pendingFolder ? [...parent, pendingFolder] : parent;
			pendingFolder = undefined;
			folderStack.push(next);
			const folder = folderForSegments(next);
			for (const path of folder ? folderLineage(folder) : []) {
				if (seenFolders.has(path.toLowerCase())) continue;
				seenFolders.add(path.toLowerCase());
				folders.push(path);
			}
		} else if (tag === 'A') {
			total++;
			const target = normalizeImportedUrl(element.getAttribute('href') ?? '');
			if (!target) {
				unsupported++;
				continue;
			}
			const title = cleanText(element.textContent ?? '') || target.hostname;
			const bookmark: Bookmark = { url: target.url, title };
			const addedTime = parseBookmarkAddedTime(element.getAttribute('ADD_DATE'));
			if (addedTime !== undefined) bookmark.time = addedTime;
			const folder = folderForSegments(folderStack[folderStack.length - 1] ?? []);
			if (folder) bookmark.folder = folder;
			bookmarks.push(bookmark);
			continue;
		}

		frames.push({ element, leaving: true });
		const children = element.children;
		for (let index = children.length - 1; index >= 0; index--) {
			frames.push({ element: children[index], leaving: false });
		}
	}

	return { bookmarks, folders, unsupported, total };
}

export function parseBookmarksHtml(html: string): ParsedBookmarkFile {
	const doc = new DOMParser().parseFromString(html, 'text/html');
	return parseBookmarkDocument(doc);
}
