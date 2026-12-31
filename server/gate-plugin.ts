import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { gateCookieHeader, hasGateCookie, shouldGate, stripClientScripts } from './gate.ts';
import { routeMap } from './route-map.ts';

const documentDestinations: ReadonlySet<string> = new Set(['', 'document', 'iframe', 'frame']);
const internalPrefixes = [
	'/@',
	routeMap.proxyPrefix,
	'/node_modules/',
	'/src/',
	routeMap.assetPrefix,
];

export function isPageRequest(
	request: Pick<IncomingMessage, 'method' | 'url' | 'headers'>,
): boolean {
	if (request.method !== 'GET' && request.method !== 'HEAD') return false;
	const destination = String(request.headers['sec-fetch-dest'] ?? '').toLowerCase();
	if (!documentDestinations.has(destination)) return false;
	const path = (request.url ?? '/').split(/[?#]/, 1)[0];
	if (path === '/' || path === '/index.html') return true;
	if (internalPrefixes.some((prefix) => path.startsWith(prefix))) return false;
	return !path.slice(path.lastIndexOf('/') + 1).includes('.');
}

export function gateMiddleware(readCover: () => Promise<string>) {
	return async (
		request: IncomingMessage,
		response: ServerResponse,
		next: (error?: unknown) => void,
	): Promise<void> => {
		if (
			!isPageRequest(request) ||
			!shouldGate(request.url ?? '/', request.headers, request.rawHeaders)
		) {
			next();
			return;
		}
		let cover: string;
		try {
			cover = stripClientScripts(await readCover());
		} catch (error) {
			next(error);
			return;
		}
		response.statusCode = 200;
		response.setHeader('content-type', 'text/html; charset=utf-8');
		response.setHeader('cache-control', 'no-store');
		response.setHeader('content-security-policy', "frame-ancestors 'self'");
		if (!hasGateCookie(request.headers)) {
			response.setHeader('set-cookie', gateCookieHeader(request.headers));
		}
		response.end(request.method === 'HEAD' ? undefined : cover);
	};
}

export function gatePlugin(): Plugin {
	const enabled = process.env.NUGGETS_GATE !== 'off';
	return {
		name: 'nuggets-gate',
		configureServer(server) {
			if (!enabled) return;
			const page = resolve(server.config.root, 'index.html');
			server.middlewares.use(gateMiddleware(() => readFile(page, 'utf8')));
		},
		configurePreviewServer(server) {
			if (!enabled) return;
			const page = resolve(server.config.root, server.config.build.outDir, 'index.html');
			server.middlewares.use(gateMiddleware(() => readFile(page, 'utf8')));
		},
	};
}
