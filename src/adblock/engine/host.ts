import type { AdblockRequestContext, AdblockResourceType } from './types';

const hostnamePattern =
	/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

export function normalizeHostname(value: string): string | undefined {
	let host = value.trim().toLowerCase();
	while (host.startsWith('*.')) host = host.slice(2);
	host = host.replace(/\.$/, '');
	if (!host || host.length > 255) return undefined;
	if (!hostnamePattern.test(host)) return undefined;
	return host;
}

export function normalizeRequestHost(value: string): string {
	return value.trim().toLowerCase().replace(/\.$/, '');
}

export function hostMatchesDomain(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

export function hostSuffixes(host: string): string[] {
	const suffixes: string[] = [];
	let index = 0;
	while (index <= host.length) {
		suffixes.push(host.slice(index));
		const dot = host.indexOf('.', index);
		if (dot === -1) break;
		index = dot + 1;
	}
	return suffixes;
}

const secondLevelLabels = new Set([
	'ac',
	'co',
	'com',
	'edu',
	'go',
	'gov',
	'gv',
	'ne',
	'net',
	'or',
	'org',
]);

export function siteDomain(host: string): string {
	if (/^[\d.]+$/.test(host) || host.includes(':')) return host;
	const labels = host.split('.');
	const tld = labels[labels.length - 1];
	if (tld === 'localhost') return 'localhost';
	if (labels.length <= 2) return host;
	const take =
		tld?.length === 2 && secondLevelLabels.has(labels[labels.length - 2] ?? '') ? 3 : 2;
	return labels.slice(-take).join('.');
}

export function resourceTypeFor(destination: string | undefined): AdblockResourceType {
	switch ((destination ?? '').toLowerCase()) {
		case 'document':
			return 'document';
		case 'iframe':
		case 'frame':
		case 'sub_frame':
		case 'embed':
		case 'object':
			return 'subdocument';
		case 'script':
			return 'script';
		case 'img':
		case 'image':
			return 'image';
		case 'stylesheet':
		case 'style':
			return 'stylesheet';
		case 'font':
			return 'font';
		case 'media':
		case 'audio':
		case 'video':
			return 'media';
		case 'xmlhttprequest':
		case 'fetch':
		case 'beacon':
			return 'xmlhttprequest';
		case 'ping':
			return 'ping';
		case 'websocket':
			return 'websocket';
		case 'popup':
			return 'popup';
		default:
			return 'other';
	}
}

function explicitTopLevel(context?: AdblockRequestContext): boolean | undefined {
	if (!context) return undefined;
	if (typeof context.topLevel === 'boolean') return context.topLevel;
	if (typeof context.isTopLevel === 'boolean') return context.isTopLevel;
	if (typeof context.isSubframe === 'boolean') return !context.isSubframe;
	if (typeof context.isIframe === 'boolean') return !context.isIframe;
	return undefined;
}

export function isTopLevelNavigation(context?: AdblockRequestContext): boolean {
	const destination = (context?.destination ?? '').toLowerCase();
	if (destination === 'document') return true;
	if (destination !== 'iframe') return false;
	return explicitTopLevel(context) === true;
}

export function resolveSourceHost(requestHost: string, context?: AdblockRequestContext): string {
	if (!context || !context.sourceUrl) return requestHost;
	if (isTopLevelNavigation(context)) return requestHost;
	try {
		const source = new URL(context.sourceUrl);
		if (source.protocol === 'http:' || source.protocol === 'https:') {
			const host = normalizeRequestHost(source.hostname);
			if (host) return host;
		}
	} catch {}
	return requestHost;
}
