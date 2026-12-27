function openStorage(): Record<string, string> {
	try {
		return window.localStorage;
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
};

export function readEntries(key: string, fallback: Entry[] = []): Entry[] {
	try {
		const pages: unknown = JSON.parse(storage[key] ?? 'null');
		if (!Array.isArray(pages)) return [...fallback];
		return pages.filter((p) => typeof p?.title === 'string' && typeof p.url === 'string');
	} catch {
		return [...fallback];
	}
}
export function writeEntries(key: string, pages: Entry[]) {
	storage[key] = JSON.stringify(pages);
}

export function editEntry(entries: Entry[], index: number, replacement?: Entry): Entry[] {
	return entries.flatMap((entry, i) => {
		if (i === index) return replacement ? [replacement] : [];
		return entry.url === replacement?.url ? [] : [entry];
	});
}
