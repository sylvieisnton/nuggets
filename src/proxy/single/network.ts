import type { RinClient } from '@sylvieisnton/rin-transport';
import { adblockBlocksRequest } from '../../adblock';
import { isBlockedProxyUrl } from '../blocked-hosts';
import { rinOptions } from '../rin';
import { CookieJar } from './cookies';

const maxBodySize = 48 * 1024 * 1024;

export const cookieJar = new CookieJar();

let client: Promise<RinClient> | undefined;

export function relayClient(): Promise<RinClient> {
	client ??= Promise.all([import('@sylvieisnton/rin-transport'), rinOptions()])
		.then(async ([{ RinClient }, options]) => {
			const transport = new RinClient(options);
			try {
				await transport.init();
				return transport;
			} catch (error) {
				transport.close();
				throw error;
			}
		})
		.catch((error: unknown) => {
			client = undefined;
			throw error;
		});
	return client;
}

export type Destination = NonNullable<Parameters<typeof adblockBlocksRequest>[1]>['destination'];

export type RelayRequest = {
	method?: string;
	headers?: [string, string][];
	body?: ArrayBuffer | null;
	destination: Destination;
	referrer?: string;
	topLevel?: boolean;
	credentials?: boolean;
	signal?: AbortSignal;
};

export type RelayResponse = {
	url: string;
	status: number;
	statusText: string;
	headers: Headers;
	body: ArrayBuffer;
};

const accepts: Partial<Record<string, string>> = {
	document: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
	iframe: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
	style: 'text/css,*/*;q=0.1',
	image: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
};

function requestHeaders(url: URL, method: string, request: RelayRequest): [string, string][] {
	const headers = new Map<string, [string, string]>();
	const add = (name: string, value: string) => headers.set(name.toLowerCase(), [name, value]);
	add('user-agent', navigator.userAgent);
	add('accept', accepts[request.destination ?? ''] ?? '*/*');
	add('accept-language', navigator.languages?.join(',') || 'en-US');
	if (request.destination === 'document' || request.destination === 'iframe') {
		add('sec-fetch-mode', 'navigate');
	}
	if (request.referrer) {
		const referrer = new URL(request.referrer);
		const sameOrigin = referrer.origin === url.origin;
		add('referer', sameOrigin ? referrer.href.split('#')[0] : `${referrer.origin}/`);
		if (method !== 'GET' && method !== 'HEAD') add('origin', referrer.origin);
		else if (!sameOrigin && request.destination === 'empty') add('origin', referrer.origin);
	}
	for (const [name, value] of request.headers ?? []) add(name, value);
	const cookie = request.credentials === false ? '' : cookieJar.header(url);
	if (cookie) add('cookie', cookie);
	return [...headers.values()];
}

export async function relayFetch(input: string, request: RelayRequest): Promise<RelayResponse> {
	const transport = await relayClient();
	let url = new URL(input);
	let method = request.method?.toUpperCase() ?? 'GET';
	let body = request.body ?? null;
	for (let redirects = 0; redirects <= 10; redirects++) {
		request.signal?.throwIfAborted();
		if (url.protocol !== 'http:' && url.protocol !== 'https:') {
			throw new Error('Unsupported address.');
		}
		if (
			isBlockedProxyUrl(url.href) ||
			adblockBlocksRequest(url.href, {
				sourceUrl: request.referrer,
				destination: request.destination,
				topLevel: request.topLevel,
			})
		) {
			throw new Error('This address is blocked by your browsing rules.');
		}
		const debugHeaders = requestHeaders(url, method, request);
		if (url.href.includes('bulk-route-definitions')) console.log('RELAYREQ', url.href, method, request.destination, JSON.stringify(debugHeaders), body?.byteLength ?? 0);
		const response = await transport.request(
			url,
			method,
			body,
			debugHeaders,
			request.signal,
		);
		if (url.href.includes('bulk-route-definitions')) console.log('RELAYRESP', response.status, JSON.stringify([...response.headers]));
		const headers = new Headers();
		for (const [name, value] of response.headers) {
			try {
				headers.append(name, value);
			} catch {}
			if (name.toLowerCase() === 'set-cookie' && request.credentials !== false) {
				cookieJar.set(url, value);
			}
		}
		const location = headers.get('location');
		if ([301, 302, 303, 307, 308].includes(response.status) && location) {
			await new Response(response.body).body?.cancel();
			url = new URL(location, url);
			if (response.status === 303 || (response.status < 303 && method === 'POST')) {
				method = 'GET';
				body = null;
			}
			continue;
		}
		const bytes = await new Response(response.body).arrayBuffer();
		if (bytes.byteLength > maxBodySize) throw new Error('The response is too large.');
		return {
			url: url.href,
			status: response.status,
			statusText: response.statusText,
			headers,
			body: bytes,
		};
	}
	throw new Error('Too many redirects.');
}

export function mimeType(headers: Headers): string {
	return headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
}

export function decodeText(body: ArrayBuffer, headers: Headers): string {
	let charset = /charset\s*=\s*["']?([^"';\s]+)/i.exec(headers.get('content-type') ?? '')?.[1];
	if (!charset) {
		const start = new TextDecoder('latin1').decode(body.slice(0, 2048));
		charset = /<meta[^>]+charset\s*=\s*["']?([^"'/>;\s]+)/i.exec(start)?.[1];
	}
	try {
		return new TextDecoder(charset || 'utf-8').decode(body);
	} catch {
		return new TextDecoder().decode(body);
	}
}

export function dataUrl(type: string, body: ArrayBuffer | string): string {
	const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : new Uint8Array(body);
	let binary = '';
	for (let index = 0; index < bytes.length; index += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
	}
	return `data:${type || 'application/octet-stream'};base64,${btoa(binary)}`;
}
