import type { AdblockMode } from '../engine/types';
import { adblockFilterLists, defaultEnabledLists, validModes } from './catalog';
import { parseJson } from '../../shared/utils';
import { readSetting } from '../../shared/setting-storage';

export const adblockModeKey = 'adblockMode';
export const adblockListsKey = 'adblockLists';
export const adblockCustomFiltersKey = 'adblockCustomFilters';
export const adblockAllowlistKey = 'adblockAllowlist';

export function normalizeAdblockMode(value: unknown): AdblockMode {
	return validModes.find((mode) => mode === value) ?? 'optimal';
}

export function normalizeAdblockListIds(values: readonly unknown[]): string[] {
	const known = new Set(adblockFilterLists.map((list) => list.id));
	const ids = new Set<string>();
	for (const value of values) {
		if (typeof value === 'string' && known.has(value)) ids.add(value);
	}
	return [...ids];
}

export function readAdblockMode(): AdblockMode {
	return normalizeAdblockMode(readSetting(adblockModeKey));
}

export function readAdblockLists(): string[] {
	const raw = readSetting(adblockListsKey);
	if (raw === null || raw === undefined) return defaultEnabledLists();
	const parsed = parseJson(raw);
	return Array.isArray(parsed) ? normalizeAdblockListIds(parsed) : defaultEnabledLists();
}

export function readAdblockCustomFilters(): string {
	return readSetting(adblockCustomFiltersKey) ?? '';
}

export function mergeAdblockCustomFilters(
	existing: string,
	additions: string | readonly string[],
): string {
	const existingText = typeof existing === 'string' ? existing : '';
	const existingLines = existingText ? existingText.split(/\r\n|\r|\n/) : [];
	const seen = new Set<string>();
	for (const line of existingLines) {
		const trimmed = line.trim();
		if (trimmed) seen.add(trimmed);
	}
	const rawLines: string[] = [];
	if (typeof additions === 'string') {
		rawLines.push(...additions.split(/\r\n|\r|\n/));
	} else if (Array.isArray(additions)) {
		for (const value of additions) {
			if (typeof value !== 'string') continue;
			rawLines.push(...value.split(/\r\n|\r|\n/));
		}
	}
	const appended: string[] = [];
	for (const raw of rawLines) {
		const line = raw.trim();
		if (!line || seen.has(line)) continue;
		seen.add(line);
		appended.push(line);
	}
	if (!appended.length) return existingText;
	return [...existingLines, ...appended].join('\n');
}

const maxAllowlistHostLength = 255;
const allowlistHostLabelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeAdblockAllowlistDomain(value: string): string {
	if (typeof value !== 'string') return '';
	let domain = value.trim().toLowerCase();
	while (domain.startsWith('*.')) domain = domain.slice(2);
	domain = domain.replace(/\.$/, '');
	if (!domain || domain.length > maxAllowlistHostLength) return '';
	for (const label of domain.split('.')) {
		if (!allowlistHostLabelPattern.test(label)) return '';
	}
	return domain;
}

export function adblockSiteHost(url: string): string {
	if (typeof url !== 'string' || !url.trim()) return '';
	let parsed: URL;
	try {
		parsed = new URL(url.trim());
	} catch {
		return '';
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
	return parsed.hostname.toLowerCase().replace(/\.+$/, '');
}

function hostMatchesAllowlistEntry(host: string, entry: string): boolean {
	return host === entry || host.endsWith(`.${entry}`);
}

export function normalizeAllowlist(values: readonly unknown[]): string[] {
	const result: string[] = [];
	const seen = new Set<string>();
	for (const value of Array.isArray(values) ? values : []) {
		if (typeof value !== 'string') continue;
		const trimmed = value.trim();
		const negated = trimmed.startsWith('!');
		const domain = normalizeAdblockAllowlistDomain(negated ? trimmed.slice(1) : trimmed);
		if (!domain) continue;
		const entry = negated ? `!${domain}` : domain;
		if (seen.has(entry)) continue;
		seen.add(entry);
		result.push(entry);
	}
	return result;
}

export function readAdblockAllowlist(): string[] {
	const raw = readSetting(adblockAllowlistKey);
	if (raw === null || raw === undefined) return [];
	const parsed = parseJson(raw);
	if (!Array.isArray(parsed)) return [];
	return normalizeAllowlist(parsed);
}

export function isAdblockAllowlisted(url: string | undefined): boolean {
	const host = adblockSiteHost(url ?? '');
	if (!host) return false;
	const allowlist = readAdblockAllowlist();
	for (const entry of allowlist) {
		if (entry.startsWith('!') && hostMatchesAllowlistEntry(host, entry.slice(1))) return false;
	}
	return allowlist.some(
		(entry) => !entry.startsWith('!') && hostMatchesAllowlistEntry(host, entry),
	);
}

export function nextAdblockAllowlist(url: string, allowlisted: boolean): string[] | undefined {
	const host = adblockSiteHost(url);
	if (!host) return undefined;
	const current = readAdblockAllowlist();
	let next: string[];
	if (allowlisted) {
		next = current.filter(
			(entry) => !(entry.startsWith('!') && hostMatchesAllowlistEntry(host, entry.slice(1))),
		);
		if (
			!next.some((entry) => !entry.startsWith('!') && hostMatchesAllowlistEntry(host, entry))
		) {
			next = [...next, host];
		}
	} else {
		next = current.filter((entry) => entry !== host);
		const hasBroaderPlainEntry = next.some(
			(entry) =>
				!entry.startsWith('!') && entry !== host && hostMatchesAllowlistEntry(host, entry),
		);
		const hasPlainEntry = next.some(
			(entry) => !entry.startsWith('!') && hostMatchesAllowlistEntry(host, entry),
		);
		if (hasBroaderPlainEntry) {
			const negation = `!${host}`;
			if (!next.includes(negation)) next = [...next, negation];
		} else if (!hasPlainEntry) {
			next = next.filter(
				(entry) =>
					!(entry.startsWith('!') && hostMatchesAllowlistEntry(host, entry.slice(1))),
			);
		}
	}
	return next;
}
