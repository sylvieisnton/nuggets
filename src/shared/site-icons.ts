import { decodeImageDataUrl, isImageDataUrl, readImageDataUrl } from './image-data';
import { proxiedUrl } from '../proxy';
import { relayFetch } from '../proxy/single/network';
import { proxyPrefix } from './paths';
import { hasStartupSettled, startupSettled } from './startup';
import { storage } from './storage';
import { storageKey } from './storage-key';
import { activeTabIsPrivate } from '../tabs/private';
import { pruneExpired } from './utils';

const single = typeof __NUGGETS_SINGLE__ !== 'undefined' && __NUGGETS_SINGLE__;

type SiteIconOptions = { private?: boolean };

const pending = new Map<string, Promise<string | undefined>>();
const missLifetime = 300000;
const retryDelay = 5000;
const missKey = storageKey('siteIconMisses:v2');
const misses = readMisses();
const transientMisses = new Map<string, number>();
const privateMisses = new Map<string, number>();

function readMisses(): Map<string, number> {
	try {
		const saved: unknown = JSON.parse(sessionStorage.getItem(missKey) ?? '{}');
		if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return new Map();
		const now = Date.now();
		return new Map(
			Object.entries(saved).filter(
				(entry): entry is [string, number] =>
					typeof entry[1] === 'number' &&
					entry[1] > now &&
					entry[1] <= now + missLifetime,
			),
		);
	} catch {
		return new Map();
	}
}

function rememberMiss(origin: string, confirmed: boolean, isPrivate: boolean) {
	const now = Date.now();
	const cache = isPrivate ? privateMisses : confirmed ? misses : transientMisses;
	pruneExpired(cache, now);
	cache.set(origin, now + (confirmed ? missLifetime : retryDelay));
	if (!confirmed || isPrivate) return;
	try {
		sessionStorage.setItem(missKey, JSON.stringify(Object.fromEntries(misses)));
	} catch {}
}

function hasMiss(cache: Map<string, number>, origin: string): boolean {
	const expires = cache.get(origin);
	if (expires === undefined) return false;
	if (expires > Date.now()) return true;
	cache.delete(origin);
	return false;
}

let parsedIcons: { raw: string; icons: Readonly<Record<string, unknown>> } | undefined;

function parseIcons(raw: string): Record<string, unknown> {
	try {
		const value: unknown = JSON.parse(raw);
		return value && typeof value === 'object' && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

function storedIcons(): Readonly<Record<string, unknown>> {
	let raw: string;
	try {
		raw = storage.siteIcons ?? '{}';
	} catch {
		return {};
	}
	if (parsedIcons?.raw !== raw) parsedIcons = { raw, icons: parseIcons(raw) };
	return parsedIcons.icons;
}

function cache(): Record<string, unknown> {
	return { ...storedIcons() };
}

function writeCache(icons: Record<string, unknown>) {
	try {
		storage.siteIcons = JSON.stringify(icons);
	} catch {}
}

function webOrigin(value: string): string | undefined {
	const url = URL.parse(value);
	if (url?.protocol === 'http:' || url?.protocol === 'https:') return url.origin;
}

export function cachedSiteIcon(value: string): string | undefined {
	const origin = webOrigin(value);
	const icon = origin ? storedIcons()[origin] : undefined;
	if (isImageDataUrl(icon)) return icon;
}

async function verifiedCachedIcon(
	origin: string,
	isPrivate: boolean,
): Promise<{ icon?: string; discarded?: boolean }> {
	let icons = cache();
	while (Object.hasOwn(icons, origin)) {
		const source = icons[origin];
		if (isImageDataUrl(source)) {
			const icon = await decodeImageDataUrl(source);
			icons = cache();
			if (icons[origin] !== source) continue;
			if (icon) return { icon };
		}
		delete icons[origin];
		if (!isPrivate) writeCache(icons);
		return { discarded: true };
	}
	return {};
}

async function singleResponse(url: string): Promise<Response> {
	const response = await relayFetch(url, {
		destination: 'image',
		referrer: new URL('/', url).href,
		credentials: false,
	});
	return new Response([204, 205, 304].includes(response.status) ? null : response.body, {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers,
	});
}

async function fetchIcon(origin: string): Promise<{ icon?: string; confirmedMiss: boolean }> {
	let confirmedMiss = true;
	async function request(
		url: string,
		alreadyProxied: boolean,
	): Promise<{ response: Response; url: string } | undefined> {
		if (single) return { response: await singleResponse(url), url };
		const target = alreadyProxied ? url : await proxiedUrl(url);
		if (!target) return undefined;
		return {
			response: await fetch(target, { credentials: 'omit', redirect: 'manual' }),
			url: target,
		};
	}
	async function probe(
		url: string,
		read: (response: Response, target: string) => Promise<string | undefined>,
		alreadyProxied = false,
	) {
		try {
			const result = await request(url, alreadyProxied);
			if (result) {
				if (result.response.ok) return await read(result.response, result.url);
				if (result.response.status === 404 || result.response.status === 410) return;
			}
		} catch {}
		confirmedMiss = false;
	}

	const direct = await probe(new URL('/favicon.ico', origin).href, (response) =>
		readImageDataUrl(response),
	);
	if (direct) return { icon: direct, confirmedMiss: false };
	const linked = await probe(new URL('/', origin).href, async (response, pageUrl) => {
		const document = new DOMParser().parseFromString(await response.text(), 'text/html');
		for (const link of document.querySelectorAll('link[rel][href]')) {
			const rel = link.getAttribute('rel')!.toLowerCase().split(/\s+/);
			if (!rel.includes('icon') && !rel.includes('apple-touch-icon')) continue;
			const href = link.getAttribute('href')!;
			if (isImageDataUrl(href)) {
				const image = await decodeImageDataUrl(href);
				if (image) return image;
				confirmedMiss = false;
				continue;
			}
			const resolved = URL.parse(href, pageUrl);
			if (!resolved) continue;
			if (single) {
				if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
			} else if (
				resolved.origin !== location.origin ||
				!resolved.pathname.startsWith(proxyPrefix)
			) {
				continue;
			}
			const image = await probe(
				resolved.href,
				(response) => readImageDataUrl(response),
				!single,
			);
			if (image) return image;
		}
	});
	if (linked) return { icon: linked, confirmedMiss: false };
	const host = new URL(origin).hostname;
	const fallback = await probe(`https://icons.duckduckgo.com/ip3/${host}.ico`, (response) =>
		readImageDataUrl(response),
	);
	return { icon: fallback, confirmedMiss: !fallback && confirmedMiss };
}

export function siteIcon(
	value: string,
	options: SiteIconOptions = {},
): Promise<string | undefined> {
	const origin = webOrigin(value);
	if (!origin) return Promise.resolve(undefined);
	const isPrivate = options.private ?? activeTabIsPrivate();
	const key = `${origin}\0${isPrivate ? 'private' : 'normal'}`;
	let request = pending.get(key);
	if (!request) {
		request = lookupIcon(origin, isPrivate)
			.catch(() => undefined)
			.finally(() => pending.delete(key));
		pending.set(key, request);
	}
	return request;
}

export function scheduleSiteIcon(
	value: string,
	apply: (source: string) => void,
	timeout = 2000,
	options: SiteIconOptions = {},
): void {
	const isPrivate = options.private ?? activeTabIsPrivate();
	const run = () => {
		void siteIcon(value, { private: isPrivate }).then((source) => {
			if (source) apply(source);
		});
	};
	const schedule = () => {
		if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout });
		else window.setTimeout(run, 0);
	};
	if (cachedSiteIcon(value) || hasStartupSettled()) schedule();
	else void startupSettled().then(schedule);
}

async function lookupIcon(origin: string, isPrivate: boolean): Promise<string | undefined> {
	const saved = await verifiedCachedIcon(origin, isPrivate);
	if (saved.icon) return saved.icon;
	if (
		!saved.discarded &&
		(hasMiss(isPrivate ? privateMisses : misses, origin) || hasMiss(transientMisses, origin))
	)
		return;

	const { icon, confirmedMiss } = await fetchIcon(origin);
	const peer = await verifiedCachedIcon(origin, isPrivate);
	if (peer.icon) return peer.icon;
	if (!icon) {
		rememberMiss(origin, confirmedMiss, isPrivate);
		return;
	}
	if (isPrivate) return icon;
	const icons = cache();
	icons[origin] = icon;
	writeCache(icons);
	return icon;
}

export function captureIcon(image: HTMLImageElement | null): string | undefined {
	if (!image?.naturalWidth) return;
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 24;
	try {
		canvas.getContext('2d')?.drawImage(image, 0, 0, 24, 24);
		return canvas.toDataURL('image/png');
	} catch {
		return;
	}
}

export function iconIsDark(source: HTMLImageElement | string): Promise<boolean> {
	const analyze = (image: HTMLImageElement) => {
		try {
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 32;
			const context = canvas.getContext('2d', { willReadFrequently: true });
			if (!context) return false;
			context.drawImage(image, 0, 0, 32, 32);
			const pixels = context.getImageData(0, 0, 32, 32).data;
			let max = 0;
			let visible = 0;
			for (let index = 0; index < pixels.length; index += 4) {
				if (pixels[index + 3] < 64) continue;
				visible++;
				const luminance =
					(0.2126 * pixels[index] +
						0.7152 * pixels[index + 1] +
						0.0722 * pixels[index + 2]) /
					255;
				if (luminance > max) max = luminance;
			}
			return visible > 0 && max < 0.3;
		} catch {
			return false;
		}
	};
	if (typeof source !== 'string') return Promise.resolve(analyze(source));
	return new Promise((resolve) => {
		const image = new Image();
		image.onload = () => resolve(analyze(image));
		image.onerror = () => resolve(false);
		image.src = source;
	});
}
