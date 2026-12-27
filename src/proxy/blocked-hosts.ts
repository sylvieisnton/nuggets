import { parseJson } from '../shared/utils.ts';
import { readSetting, writeSetting } from '../shared/setting-storage.ts';

export const blockedHostSuffixes = ['rev.iq', 'r9x.in', 'atpnd.com', 'bellnewyork.org'] as const;

export const blockedHostsKey = 'blockedHosts';

export const maxBlockedHosts = 500;

const maxBlockedHostLength = 255;

function normalizeHostname(value: string): string | undefined {
	let host = value.trim().toLowerCase();
	while (host.startsWith('*.') || host.startsWith('.')) {
		host = host.startsWith('*.') ? host.slice(2) : host.slice(1);
	}
	if (!host || host.length > maxBlockedHostLength) return undefined;
	if (!/^[a-z0-9.-]+$/.test(host)) return undefined;
	const labels = host.split('.');
	if (labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
		return undefined;
	}
	return host;
}

function collectHosts(values: readonly unknown[], strict = false): string[] {
	const hosts = new Set<string>();
	for (const value of values) {
		if (typeof value !== 'string') continue;
		const host = normalizeHostname(value);
		if (!host) {
			if (strict) throw new Error(`Invalid blocked host: ${value}`);
			continue;
		}
		if (hosts.has(host)) continue;
		if (hosts.size >= maxBlockedHosts) {
			if (strict) {
				throw new Error(`Too many blocked hosts (maximum ${maxBlockedHosts}).`);
			}
			break;
		}
		hosts.add(host);
	}
	return [...hosts];
}

export function parseBlockedHosts(text: string): string[] {
	if (typeof text !== 'string') return [];
	const tokens = text.split(/[\r\n,]+/).map((token) => token.trim());
	return collectHosts(tokens.filter(Boolean), true);
}

let parsedHosts: { raw: string; hosts: readonly string[] } | undefined;

function parseStoredHosts(raw: string): string[] {
	const parsed = parseJson(raw);
	return Array.isArray(parsed) ? collectHosts(parsed) : [];
}

export function readCustomBlockedHosts(): string[] {
	const raw = readSetting(blockedHostsKey);
	if (!raw) return [];
	if (parsedHosts?.raw !== raw) {
		parsedHosts = { raw, hosts: parseStoredHosts(raw) };
	}
	return [...parsedHosts.hosts];
}

export function writeCustomBlockedHosts(hosts: string[]): void {
	const normalized = collectHosts(Array.isArray(hosts) ? hosts : []);
	writeSetting(blockedHostsKey, JSON.stringify(normalized));
}

export function allBlockedHostSuffixes(): string[] {
	const suffixes = new Set<string>(blockedHostSuffixes);
	for (const host of readCustomBlockedHosts()) suffixes.add(host);
	return [...suffixes];
}

export function isBlockedProxyUrl(value: URL | string): boolean {
	let url: URL;
	try {
		url = typeof value === 'string' ? new URL(value) : value;
	} catch {
		return false;
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
	const host = url.hostname.toLowerCase().replace(/\.$/, '');
	return allBlockedHostSuffixes().some(
		(suffix) => host === suffix || host.endsWith(`.${suffix}`),
	);
}

export function blockedProxyResponse(): Response {
	return new Response(null, { status: 204 });
}
