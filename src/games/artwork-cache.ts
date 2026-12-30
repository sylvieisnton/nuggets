import { isImageDataUrl } from '../shared/image-data';

export const artworkCacheName = 'nuggets-artwork-v1';
const storedHeader = 'x-nuggets-stored';
const lifetime = 30 * 24 * 60 * 60 * 1000;
export const maxStoredArtwork = 600;
const pruneInterval = 32;
let writes = 0;

async function openArtworkCache(): Promise<Cache | undefined> {
	try {
		return typeof caches === 'undefined' ? undefined : await caches.open(artworkCacheName);
	} catch {
		return undefined;
	}
}

export async function readStoredArtwork(url: string): Promise<string | undefined> {
	const cache = await openArtworkCache();
	if (!cache) return;
	try {
		const response = await cache.match(url);
		if (!response) return;
		if (Date.now() - Number(response.headers.get(storedHeader)) > lifetime) return;
		const image = await response.text();
		return isImageDataUrl(image) ? image : undefined;
	} catch {
		return undefined;
	}
}

export async function storeArtwork(url: string, image: string): Promise<void> {
	const cache = await openArtworkCache();
	if (!cache) return;
	try {
		await cache.put(
			url,
			new Response(image, { headers: { [storedHeader]: String(Date.now()) } }),
		);
		if (writes++ % pruneInterval) return;
		const requests = await cache.keys();
		const excess = requests.slice(0, Math.max(0, requests.length - maxStoredArtwork));
		await Promise.all(excess.map((request) => cache.delete(request)));
	} catch {}
}
