import {
	adblockSiteHost,
	isAdblockAllowlisted,
	normalizeAdblockAllowlistDomain,
	readAdblockAllowlist,
	writeAdblockAllowlist,
} from '../adblock';
import { storage } from '../shared/storage';
import { clampZoom, defaultZoom } from './zoom';

export const zoomSitesKey = 'zoomSites';
export const mutedSitesKey = 'mutedSites';
export const maxSiteEntries = 100;

export type SiteSettings = {
	host: string;
	zoom: number;
	muted: boolean;
	adblockEnabled: boolean;
	customized: boolean;
};

export type SitePreferenceTarget = {
	zoom?: number;
	muted: boolean;
	manualMuted?: boolean;
	audio: { setVolume(volume: number): void };
};

export type SitePreferenceOptions = {
	preserveZoom?: boolean;
};

const reservedHosts = new Set(['__proto__', 'prototype', 'constructor']);

function normalizeSiteHost(value: string): string {
	if (typeof value !== 'string') return '';
	const host = normalizeAdblockAllowlistDomain(value);
	if (!host || reservedHosts.has(host)) return '';
	return host;
}

export function siteHost(url: string): string {
	return adblockSiteHost(url);
}

export function isSiteUrl(url: string): boolean {
	return adblockSiteHost(url) !== '';
}

function boundEntries<T>(entries: readonly T[]): T[] {
	return entries.length > maxSiteEntries
		? entries.slice(entries.length - maxSiteEntries)
		: [...entries];
}

function readStoredJson(key: string): unknown {
	const raw = storage[key];
	if (typeof raw !== 'string') return undefined;
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
}

function writeStoredJson(key: string, value: unknown): boolean {
	try {
		if (value === undefined) delete storage[key];
		else storage[key] = JSON.stringify(value);
		return true;
	} catch {
		return false;
	}
}

function zoomEntries(sites: object): [string, number][] {
	const entries = Object.entries(sites as Record<string, unknown>).flatMap(([key, value]) => {
		const host = normalizeSiteHost(key);
		if (!host || typeof value !== 'number' || !Number.isFinite(value)) return [];
		const zoom = clampZoom(value);
		if (zoom === defaultZoom) return [];
		return [[host, zoom] as [string, number]];
	});
	return boundEntries(entries);
}

function uniqueHosts(values: readonly unknown[]): string[] {
	const hosts = values.map((value) =>
		typeof value === 'string' ? normalizeSiteHost(value) : '',
	);
	return boundEntries([...new Set(hosts.filter(Boolean))]);
}

export function readZoomSites(): Record<string, number> {
	const parsed = readStoredJson(zoomSitesKey);
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
	return Object.fromEntries(zoomEntries(parsed));
}

export function writeZoomSites(sites: Record<string, number>): boolean {
	const entries = zoomEntries(sites);
	return writeStoredJson(zoomSitesKey, entries.length ? Object.fromEntries(entries) : undefined);
}

export function readSiteZoom(url: string): number | undefined {
	const host = siteHost(url);
	if (!host) return undefined;
	return readZoomSites()[host];
}

export function rememberSiteZoom(url: string, zoom: number): boolean {
	const host = siteHost(url);
	if (!host) return false;
	const next = clampZoom(zoom);
	const entries = Object.entries(readZoomSites()).filter(([key]) => key !== host);
	if (next !== defaultZoom) entries.push([host, next]);
	return writeZoomSites(Object.fromEntries(boundEntries(entries)));
}

export function readMutedSites(): string[] {
	const parsed = readStoredJson(mutedSitesKey);
	return Array.isArray(parsed) ? uniqueHosts(parsed) : [];
}

export function writeMutedSites(hosts: readonly string[]): boolean {
	const clean = uniqueHosts(hosts);
	return writeStoredJson(mutedSitesKey, clean.length ? clean : undefined);
}

export function isSiteMuted(url: string): boolean {
	const host = siteHost(url);
	if (!host) return false;
	return readMutedSites().includes(host);
}

export function setSiteMuted(url: string, muted: boolean): boolean {
	const host = siteHost(url);
	if (!host) return false;
	const hosts = readMutedSites().filter((entry) => entry !== host);
	if (muted) hosts.push(host);
	return writeMutedSites(hosts);
}

export function siteSettings(url: string): SiteSettings {
	const host = siteHost(url);
	if (!host) {
		return {
			host: '',
			zoom: defaultZoom,
			muted: false,
			adblockEnabled: false,
			customized: false,
		};
	}
	const zoom = readZoomSites()[host] ?? defaultZoom;
	const muted = readMutedSites().includes(host);
	const adblockEnabled = !isAdblockAllowlisted(url);
	return {
		host,
		zoom,
		muted,
		adblockEnabled,
		customized: zoom !== defaultZoom || muted || !adblockEnabled,
	};
}

export function resetSiteSettings(url: string): boolean {
	const host = siteHost(url);
	if (!host) return false;
	let ok = rememberSiteZoom(url, defaultZoom);
	ok = setSiteMuted(url, false) && ok;
	try {
		const allowlist = readAdblockAllowlist();
		const next = allowlist.filter((entry) => {
			const domain = entry.startsWith('!') ? entry.slice(1) : entry;
			return domain !== host;
		});
		if (next.length !== allowlist.length) writeAdblockAllowlist(next);
	} catch {
		ok = false;
	}
	return ok;
}

export function applySitePreferences(
	target: SitePreferenceTarget,
	url: string,
	options: SitePreferenceOptions = {},
): void {
	const host = siteHost(url);
	if (!host) return;
	const zoom = readZoomSites()[host];
	if (zoom !== undefined && zoom !== defaultZoom) target.zoom = zoom;
	else if (!options.preserveZoom) target.zoom = undefined;
	const siteMuted = readMutedSites().includes(host);
	const muted = target.manualMuted ?? siteMuted;
	target.muted = muted;
	target.audio.setVolume(muted ? 0 : 1);
}
