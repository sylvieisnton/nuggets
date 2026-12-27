import type { AdblockFilterList } from './catalog';

export const adblockCacheName = 'nuggets-adblock-v1';
export const adblockCacheFetchedHeader = 'x-nuggets-fetched';
export const adblockCacheTtl = 24 * 60 * 60 * 1000;

async function openListCache(): Promise<Cache | undefined> {
	try {
		if (typeof caches === 'undefined' || !caches?.open) return undefined;
		return await caches.open(adblockCacheName);
	} catch {
		return undefined;
	}
}

export async function readCachedList(
	list: AdblockFilterList,
): Promise<{ text: string; fetched: number } | undefined> {
	const cache = await openListCache();
	if (!cache) return undefined;
	try {
		const response = await cache.match(list.url);
		if (!response) return undefined;
		const text = await response.text();
		if (!text) return undefined;
		const fetched = Number(response.headers.get(adblockCacheFetchedHeader)) || 0;
		return { text, fetched };
	} catch {
		return undefined;
	}
}

async function writeCachedList(
	list: AdblockFilterList,
	text: string,
	fetched: number,
): Promise<void> {
	const cache = await openListCache();
	if (!cache) return;
	try {
		await cache.put(
			list.url,
			new Response(text, {
				headers: {
					'content-type': 'text/plain; charset=utf-8',
					[adblockCacheFetchedHeader]: String(fetched),
				},
			}),
		);
	} catch {}
}

export async function fetchListText(list: AdblockFilterList): Promise<string> {
	if (typeof fetch !== 'function') throw new Error('Fetch is unavailable.');
	const response = await fetch(list.url, {
		mode: 'cors',
		credentials: 'omit',
		cache: 'no-cache',
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const text = await response.text();
	if (!text) throw new Error('Empty filter list.');
	await writeCachedList(list, text, Date.now());
	return text;
}
