import { proxyTargetPattern } from '../../shared/routes.ts';
import { NAVIGATION_DESTINATIONS, PROXY_PREFIX } from './constants.ts';

declare const self: ServiceWorkerGlobalScope;

const PROXY_PATH = proxyTargetPattern();

export function isProxyRequest(request: Request): boolean {
	return new URL(request.url).pathname.startsWith(PROXY_PREFIX);
}

export function unproxiedUrl(input: string): string {
	try {
		const url = new URL(input);
		const match = PROXY_PATH.exec(url.pathname);
		if (!match?.[1]) return input;
		const target = decodeURIComponent(match[1]);
		return /^https?:\/\//i.test(target) ? target : input;
	} catch {
		return input;
	}
}

function proxyFramePrefix(input: string): string {
	try {
		const match = /^(.*\/[^/]+\/[^/]+\/)/.exec(new URL(input).pathname);
		return match && new URL(input).pathname.startsWith(PROXY_PREFIX) ? (match[1] ?? '') : '';
	} catch {
		return '';
	}
}

function decode(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

function dispositionFilename(disposition: string | null): string {
	if (typeof disposition !== 'string') return '';
	const extended = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(disposition)?.[1];
	if (extended) {
		const value = extended.trim().replace(/^"|"$/g, '');
		if (value) return decode(value);
	}
	const quoted = /filename\s*=\s*"((?:[^"\\]|\\.)*)"/i.exec(disposition)?.[1];
	if (quoted !== undefined) return decode(quoted.replace(/\\(.)/g, '$1'));
	const plain = /filename\s*=\s*([^;\s]+)/i.exec(disposition)?.[1];
	return plain ? decode(plain) : '';
}

function urlFilename(input: string): string {
	try {
		const target = new URL(unproxiedUrl(input));
		const segments = target.pathname.split('/').filter(Boolean);
		const last = segments[segments.length - 1];
		return last ? decode(last) : '';
	} catch {
		return '';
	}
}

function filename(disposition: string, url: string): string {
	return dispositionFilename(disposition) || urlFilename(url) || 'download';
}

function safeFilename(name: string): string {
	return name
		.replace(/[\u0000-\u001f\u007f]/g, '')
		.replace(/[/\\]/g, '_')
		.trim();
}

function asciiFilename(name: string): string {
	return name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
}

function encodeRFC5987(value: string): string {
	return encodeURIComponent(value).replace(
		/[!'()*]/g,
		(char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
	);
}

function downloadDisposition(name: string): string {
	return `attachment; filename="${asciiFilename(name)}"; filename*=UTF-8''${encodeRFC5987(name)}`;
}

function isInlineMimeType(contentType: string | null): boolean {
	if (!contentType) return true;
	const essence = contentType.split(';')[0]?.trim().toLowerCase();
	if (!essence) return true;
	if (
		essence.startsWith('text/') ||
		essence.startsWith('image/') ||
		essence.startsWith('audio/') ||
		essence.startsWith('video/') ||
		essence.startsWith('font/') ||
		essence.startsWith('multipart/')
	)
		return true;
	return (
		essence === 'application/xhtml+xml' ||
		essence === 'application/xml' ||
		essence === 'application/json' ||
		essence === 'application/pdf' ||
		essence === 'application/javascript' ||
		essence === 'application/ecmascript'
	);
}

function isNavigation(request: Request): boolean {
	if (request.mode === 'navigate') return true;
	return NAVIGATION_DESTINATIONS.has(request.destination);
}

function isDownloadResponse(response: Response, request: Request): boolean {
	if (!isNavigation(request)) return false;
	if (response.status >= 300 && response.status < 400) return false;
	if ([204, 205, 304].includes(response.status)) return false;
	const disposition = response.headers.get('content-disposition');
	if (disposition && /attachment/i.test(disposition)) return true;
	const contentType = response.headers.get('content-type');
	return !!contentType && !isInlineMimeType(contentType);
}

export function withDownloadFilename(response: Response, url: string, request: Request): Response {
	if (!isDownloadResponse(response, request)) return response;
	const disposition = response.headers.get('content-disposition');
	const attachment = !!disposition && /attachment/i.test(disposition);
	if (attachment && dispositionFilename(disposition)) return response;
	const name = safeFilename(filename(disposition || '', url)) || 'download';
	const headers = new Headers(response.headers);
	headers.set('content-disposition', downloadDisposition(name));
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export async function trackDownload(
	response: Response,
	request: Request,
	clientId?: string,
): Promise<void> {
	if (!isDownloadResponse(response, request)) return;
	const disposition = response.headers.get('content-disposition') || '';
	const size = Number(response.headers.get('content-length')) || undefined;
	const download = {
		url: request.url,
		title: safeFilename(filename(disposition, request.url)) || 'download',
		size,
		time: Date.now(),
	};
	const frame = proxyFramePrefix(request.url);
	const clients = await self.clients.matchAll({
		type: 'window',
		includeUncontrolled: true,
	});
	for (const client of clients)
		client.postMessage({
			type: 'nuggets-download',
			download,
			frame,
			clientId: clientId || '',
		});
}
