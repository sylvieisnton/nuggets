import { storageSalt } from './build-secrets';
import { settingName, storageKey } from './storage-key';

function renamedStorage(native: Storage): Record<string, string> {
	const read = (name: string | symbol) =>
		typeof name === 'string' ? (native.getItem(storageKey(name)) ?? undefined) : undefined;
	return new Proxy<Record<string, string>>(Object.create(null), {
		get: (_target, name) => read(name),
		has: (_target, name) => read(name) !== undefined,
		set: (_target, name: string, value) => {
			native.setItem(storageKey(name), String(value));
			return true;
		},
		deleteProperty: (_target, name: string) => {
			native.removeItem(storageKey(name));
			return true;
		},
		ownKeys: () => Object.keys(native).flatMap((key) => settingName(key) ?? []),
		getOwnPropertyDescriptor: (_target, name) => {
			const value = read(name);
			return value === undefined
				? undefined
				: { value, writable: true, enumerable: true, configurable: true };
		},
	});
}

function openStorage(): Record<string, string> {
	try {
		return storageSalt ? renamedStorage(window.localStorage) : window.localStorage;
	} catch {
		return Object.create(null);
	}
}

export const storage = openStorage();

export type Entry = {
	url: string;
	title: string;
	time?: number;
	favicon?: string;
	folder?: string;
	visits?: number;
};

const historyKey = 'history';

function originOf(url: string): string | undefined {
	return /^https?:\/\/[^/?#]+/i.exec(url)?.[0].toLowerCase();
}

export function compactIcons<T extends Entry>(entries: readonly T[]): T[] {
	const newest = new Map<string, string>();
	return entries.map((entry) => {
		const origin = originOf(entry.url);
		if (!origin || !entry.favicon) return entry;
		const kept = newest.get(origin);
		if (kept !== entry.favicon) {
			if (kept === undefined) newest.set(origin, entry.favicon);
			return entry;
		}
		const copy = { ...entry };
		delete copy.favicon;
		return copy;
	});
}

export function expandIcons(entries: readonly Entry[]): Entry[] {
	const icons = new Map<string, string>();
	for (const entry of entries) {
		const origin = originOf(entry.url);
		if (origin && entry.favicon && !icons.has(origin)) icons.set(origin, entry.favicon);
	}
	return entries.map((entry) => {
		const favicon = entry.favicon ? undefined : icons.get(originOf(entry.url) ?? '');
		return favicon ? { ...entry, favicon } : entry;
	});
}

export function readEntries(key: string, fallback: Entry[] = []): Entry[] {
	try {
		const pages: unknown = JSON.parse(storage[key] ?? 'null');
		if (!Array.isArray(pages)) return [...fallback];
		const entries: Entry[] = pages.filter(
			(p) => typeof p?.title === 'string' && typeof p.url === 'string',
		);
		return key === historyKey ? expandIcons(entries) : entries;
	} catch {
		return [...fallback];
	}
}
export function writeEntries(key: string, pages: Entry[]) {
	storage[key] = JSON.stringify(key === historyKey ? compactIcons(pages) : pages);
}

export function editEntry(entries: Entry[], index: number, replacement?: Entry): Entry[] {
	return entries.flatMap((entry, i) => {
		if (i === index) return replacement ? [replacement] : [];
		return entry.url === replacement?.url ? [] : [entry];
	});
}
