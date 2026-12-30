import {
	ASSET_PREFIX,
	SHELL_CACHE,
	SHELL_CACHE_PREFIX,
	SHELL_EXCLUDED_PREFIXES,
	SHELL_PRECACHE,
} from './constants.ts';

declare const self: ServiceWorkerGlobalScope;

function isCacheableResponse(response: Response): boolean {
	if (response.headers.get('cache-control')?.includes('no-store')) return false;
	return response.ok && response.type !== 'opaque' && response.type !== 'error';
}

async function pruneStaleAssets(cache: Cache, keep: ReadonlySet<string>): Promise<void> {
	try {
		const requests = await cache.keys();
		await Promise.all(
			requests
				.filter((request) => {
					try {
						const url = new URL(request.url);
						return (
							url.origin === self.location.origin &&
							url.pathname.startsWith(ASSET_PREFIX) &&
							!keep.has(url.pathname)
						);
					} catch {
						return false;
					}
				})
				.map((request) => cache.delete(request)),
		);
	} catch {}
}

function offlineShellResponse(): Response {
	return new Response(
		'<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="theme-color" content="#11131a" /><title>Nuggets</title></head><body><main><section id="start"><div class="center"><h1>Nuggets</h1><p>You are offline. Reconnect and reload to continue.</p></div></section></main></body></html>',
		{
			status: 503,
			statusText: 'Service Unavailable',
			headers: { 'content-type': 'text/html; charset=utf-8' },
		},
	);
}

async function networkFirstShell(request: Request, pathname: string): Promise<Response> {
	let cache: Cache | undefined;
	try {
		cache = await caches.open(SHELL_CACHE);
	} catch {}
	try {
		const response = await fetch(request);
		if (cache && isCacheableResponse(response)) {
			const copy = response.clone();
			if (pathname === '/' || pathname === '/index.html') {
				await Promise.all([
					cache.put('/', copy.clone()).catch(() => {}),
					cache.put('/index.html', copy).catch(() => {}),
				]);
			} else {
				await cache.put(request, copy).catch(() => {});
			}
		}
		return response;
	} catch {
		if (cache) {
			try {
				const cached = (await cache.match('/index.html')) || (await cache.match('/'));
				if (cached) return cached;
			} catch {}
		}
		return offlineShellResponse();
	}
}

async function cacheFirstShell(request: Request): Promise<Response> {
	let cache: Cache | undefined;
	try {
		cache = await caches.open(SHELL_CACHE);
	} catch {}
	if (cache) {
		try {
			const cached = await cache.match(request);
			if (cached) return cached;
		} catch {}
	}
	const response = await fetch(request);
	if (cache && isCacheableResponse(response)) {
		cache.put(request, response.clone()).catch(() => {});
	}
	return response;
}

export function handleShellRequest(event: FetchEvent): void {
	const request = event.request;
	if (request.method !== 'GET') return;
	let url;
	try {
		url = new URL(request.url);
	} catch {
		return;
	}
	if (url.origin !== self.location.origin) return;
	if (SHELL_EXCLUDED_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;
	if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
		event.respondWith(networkFirstShell(request, url.pathname));
		return;
	}
	event.respondWith(cacheFirstShell(request));
}

export async function precacheShell(): Promise<void> {
	try {
		const cache = await caches.open(SHELL_CACHE);
		const precache = [...new Set([...SHELL_PRECACHE, ...__SHELL_ASSETS__])];
		await Promise.allSettled(
			precache.map((path) =>
				cache.add(
					new Request(new URL(path, self.location.origin).href, {
						cache: 'reload',
					}),
				),
			),
		);
		if (__SHELL_ASSETS__.length) await pruneStaleAssets(cache, new Set(__SHELL_ASSETS__));
	} catch {}
}

export async function deleteStaleShellCaches(): Promise<void> {
	try {
		const keys = await caches.keys();
		await Promise.all(
			keys
				.filter((key) => key.startsWith(SHELL_CACHE_PREFIX) && key !== SHELL_CACHE)
				.map((key) => caches.delete(key)),
		);
	} catch {}
}
