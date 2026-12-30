import { readImageDataUrl, readResponsePrefix } from '../shared/image-data';
import { proxiedUrl } from '../proxy';
import { readStoredArtwork, storeArtwork } from './artwork-cache';
import { isHttpUrl, pruneExpired } from '../shared/utils';

const sources = [
	['meta', 'property', 'og:image'],
	['meta', 'property', 'og:image:url'],
	['meta', 'property', 'og:image:secure_url'],
	['meta', 'name', 'twitter:image'],
	['meta', 'name', 'twitter:image:src'],
	['meta', 'itemprop', 'image'],
	['meta', 'name', 'image'],
	['link', 'rel', 'image_src'],
	['link', 'rel', 'thumbnail'],
] as const;

function decodeEntities(value: string): string {
	const named: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
	return value.replace(/&(?:([a-z]+)|#(\d+)|#x([\da-f]+));/gi, (match, name, decimal, hex) => {
		if (name)
			return Object.hasOwn(named, name.toLowerCase()) ? named[name.toLowerCase()] : match;
		const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
		return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
	});
}

export function extractPreviewImage(html: string, pageUrl: string): string | undefined {
	if (typeof html !== 'string' || !isHttpUrl(pageUrl)) return;
	const tags =
		/<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea|template|noscript)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>[\s\S]*?(?:<\/\1\s*>|$)|<(meta|link)(?=[\s/>])((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi;
	let priority: number = sources.length;
	let selected: string | undefined;
	for (const [, , tag, rawAttributes] of html.matchAll(tags)) {
		if (!tag) continue;
		const attributes = new Map<string, string>();
		for (const [, name, doubleQuoted, singleQuoted, unquoted] of rawAttributes.matchAll(
			/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g,
		)) {
			const key = name.toLowerCase();
			if (!attributes.has(key)) {
				attributes.set(key, decodeEntities(doubleQuoted ?? singleQuoted ?? unquoted ?? ''));
			}
		}
		const kind = tag.toLowerCase();
		for (let i = 0; i < priority; i++) {
			const [element, attribute, name] = sources[i];
			if (kind !== element) continue;
			const value = attributes.get(attribute)?.trim().toLowerCase();
			if (attribute === 'rel' ? !value?.split(/\s+/).includes(name) : value !== name)
				continue;
			const raw = attributes.get(element === 'meta' ? 'content' : 'href')?.trim();
			const url = raw ? URL.parse(raw, pageUrl)?.href : undefined;
			if (!isHttpUrl(url)) continue;
			if (i === 0) return url;
			selected = url;
			priority = i;
			break;
		}
	}
	return selected;
}

const maxHtmlBytes = 512 * 1024;
const maxImageBytes = 1.5 * 1024 * 1024;
const maxCachedImages = 64;
const missLifetime = 300000;
const images = new Map<string, string>();
const pending = new Map<string, Promise<string | undefined>>();
const misses = new Map<string, number>();

function rememberMiss(url: string) {
	const now = Date.now();
	pruneExpired(misses, now);
	misses.set(url, now + missLifetime);
}

async function requestPreview(target: string, accept: string, mayLoad: () => boolean) {
	if (!mayLoad()) return;
	const proxied = await proxiedUrl(target);
	if (proxied && mayLoad()) {
		return fetch(proxied, {
			credentials: 'omit',
			redirect: 'manual',
			headers: { Accept: accept },
		});
	}
}

async function fetchPreview(url: string, mayLoad: () => boolean): Promise<string | undefined> {
	const page = await requestPreview(url, 'text/html, application/xhtml+xml', mayLoad);
	if (page?.status === 404 || page?.status === 410) rememberMiss(url);
	if (!page?.ok) return;
	const { bytes, complete } = await readResponsePrefix(page, maxHtmlBytes);
	const previewUrl = extractPreviewImage(new TextDecoder().decode(bytes), url);
	if (!previewUrl) {
		if (complete) rememberMiss(url);
		return;
	}
	const image = await requestPreview(previewUrl, 'image/*', mayLoad);
	if (image?.status === 404 || image?.status === 410) rememberMiss(url);
	if (image?.ok) return readImageDataUrl(image, maxImageBytes);
}

async function fetchCatalogImage(url: string, mayLoad: () => boolean): Promise<string | undefined> {
	const image = await requestPreview(url, 'image/*', mayLoad);
	if (image?.status === 404 || image?.status === 410) rememberMiss(url);
	if (image?.ok) return readImageDataUrl(image, maxImageBytes);
}

function readCachedImage(url: string): string | undefined {
	const cached = images.get(url);
	if (!cached) return;
	images.delete(url);
	images.set(url, cached);
	return cached;
}

function cacheImage(url: string, image: string): void {
	images.set(url, image);
	const oldest = images.keys().next().value;
	if (oldest && images.size > maxCachedImages) images.delete(oldest);
}

function sharedPreviewRequest(
	url: string,
	mayLoad: () => boolean,
	fetchImage: () => Promise<string | undefined>,
): Promise<string | undefined> {
	const cached = readCachedImage(url);
	if (cached) return Promise.resolve(cached);
	if (!mayLoad() || (misses.get(url) ?? 0) > Date.now()) return Promise.resolve(undefined);
	misses.delete(url);
	const existing = pending.get(url);
	if (existing) return existing;
	const task = readStoredArtwork(url)
		.then(async (stored) => {
			if (stored) return stored;
			const fetched = await fetchImage();
			if (fetched) void storeArtwork(url, fetched);
			return fetched;
		})
		.then((image) => {
			if (image) cacheImage(url, image);
			return image;
		})
		.catch(() => undefined)
		.finally(() => pending.delete(url));
	pending.set(url, task);
	return task;
}

function imageKey(url: string): string | undefined {
	if (!isHttpUrl(url)) return;
	const normalized = new URL(url);
	normalized.hash = '';
	return normalized.href;
}

export function cachedImage(url: string): string | undefined {
	const key = imageKey(url);
	return key ? readCachedImage(key) : undefined;
}

export function loadCatalogImage(
	imageUrl: string,
	mayLoad: () => boolean = () => true,
): Promise<string | undefined> {
	const key = imageKey(imageUrl);
	if (!key) return Promise.resolve(undefined);
	return sharedPreviewRequest(key, mayLoad, () => fetchCatalogImage(key, mayLoad));
}

export function loadGamePreviewImage(
	gameUrl: string,
	mayLoad: () => boolean = () => true,
): Promise<string | undefined> {
	const url = imageKey(gameUrl);
	if (!url) return Promise.resolve(undefined);
	return sharedPreviewRequest(url, mayLoad, () => fetchPreview(url, mayLoad));
}
