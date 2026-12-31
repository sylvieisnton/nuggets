import { proxiedUrl, unproxiedUrl } from '../../proxy';
import { routes } from '../../shared/routes';
import {
	decodeImageDataUrl,
	isImageDataUrl,
	isStoredImageDataUrl,
	readImageDataUrl,
	readResponsePrefix,
} from '../../shared/image-data';
import { siteIcon } from '../../shared/site-icons';
import { normalizeCloakTitle, normalizeSiteUrl } from './model';

export { normalizeSiteUrl } from './model';

export const siteLookupTimeoutMs = 15000;
const maxPageBytes = 1000000;
const maxIconBytes = 1000000;
const maxIconCandidates = 5;

export type SiteLookupOptions = {
	timeoutMs?: number;
};

export type SiteDisguise = {
	url: string;
	title: string;
	icon?: string;
};

function isProxyPageUrl(value: string): boolean {
	if (typeof location === 'undefined') return false;
	const url = URL.parse(value);
	return (
		url !== null &&
		url.origin === location.origin &&
		url.pathname.startsWith(routes().proxyPrefix)
	);
}

function linkedIconCandidates(document: Document, pageUrl: string): string[] {
	const icons: string[] = [];
	const touchIcons: string[] = [];
	for (const link of document.querySelectorAll('link[rel][href]')) {
		const rel = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
		const href = link.getAttribute('href');
		if (!href) continue;
		if (rel.includes('icon')) icons.push(href);
		else if (rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed'))
			touchIcons.push(href);
	}
	const baseHref = document.querySelector('base[href]')?.getAttribute('href');
	const baseUrl = (baseHref && URL.parse(baseHref, pageUrl)?.href) || pageUrl;
	const resolved: string[] = [];
	for (const href of [...icons, ...touchIcons]) {
		const url = URL.parse(href, baseUrl);
		if (url) resolved.push(url.href);
	}
	return resolved;
}

async function fetchLinkedIcon(
	candidates: readonly string[],
	signal: AbortSignal,
): Promise<string | undefined> {
	for (const candidate of candidates.slice(0, maxIconCandidates)) {
		if (signal.aborted) return undefined;
		try {
			let image: string | undefined;
			if (isImageDataUrl(candidate)) {
				image = await decodeImageDataUrl(candidate);
			} else if (/^https?:/i.test(candidate)) {
				const proxied = await proxiedUrl(candidate);
				if (!proxied) continue;
				const response = await fetch(proxied, { credentials: 'omit', signal });
				if (!response.ok || !isProxyPageUrl(response.url)) continue;
				image = await readImageDataUrl(response, maxIconBytes);
			}
			if (isStoredImageDataUrl(image)) return image;
		} catch {}
	}
	return undefined;
}

async function findSiteIcon(
	pageUrl: string,
	candidates: readonly string[],
	signal: AbortSignal,
): Promise<string | undefined> {
	const linked = await fetchLinkedIcon(candidates, signal);
	if (linked || signal.aborted) return linked;
	const fallback = await siteIcon(new URL(pageUrl).origin, { private: true });
	return isStoredImageDataUrl(fallback) ? fallback : undefined;
}

export async function fetchSiteDisguise(
	input: string,
	options: SiteLookupOptions = {},
): Promise<SiteDisguise> {
	const url = normalizeSiteUrl(input);
	if (!url) throw new Error('Enter a valid http:// or https:// URL.');
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const expired = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			controller.abort();
			reject(new Error('The site lookup timed out.'));
		}, options.timeoutMs ?? siteLookupTimeoutMs);
	});
	expired.catch(() => undefined);
	const beforeDeadline = <T>(work: Promise<T>): Promise<T> => Promise.race([work, expired]);

	const loadPage = async () => {
		const proxyUrl = await proxiedUrl(url).catch(() => undefined);
		if (!proxyUrl) throw new Error('The proxy is not ready. Try again in a moment.');
		const response = await fetch(proxyUrl, { credentials: 'omit', signal: controller.signal });
		if (!response.ok) throw new Error(`The site returned ${response.status}.`);
		if (!isProxyPageUrl(response.url)) {
			throw new Error('The site did not load through the proxy.');
		}
		const { bytes } = await readResponsePrefix(response, maxPageBytes);
		return {
			targetUrl: (await unproxiedUrl(response.url)) ?? url,
			html: new TextDecoder().decode(bytes),
		};
	};

	try {
		const { targetUrl, html } = await beforeDeadline(loadPage());
		const document = new DOMParser().parseFromString(html, 'text/html');
		const title =
			normalizeCloakTitle(document.querySelector('title')?.textContent ?? '') ||
			normalizeCloakTitle(new URL(url).hostname);
		const icon = await beforeDeadline(
			findSiteIcon(targetUrl, linkedIconCandidates(document, targetUrl), controller.signal),
		).catch(() => undefined);
		return icon ? { url, title, icon } : { url, title };
	} finally {
		clearTimeout(timer);
	}
}
