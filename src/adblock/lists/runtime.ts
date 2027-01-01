import { writeSetting } from '../../shared/setting-storage';
import { startupSettled } from '../../shared/startup';
import {
	AdblockEngine,
	isTopLevelNavigation,
	type AdblockMode,
	type AdblockRequestContext,
} from '../engine';
import { starterRules } from '../starter-rules';
import { adblockCacheTtl, fetchListText, readCachedList } from './cache';
import { adblockFilterLists } from './catalog';
import {
	adblockAllowlistKey,
	adblockCustomFiltersKey,
	adblockListsKey,
	adblockModeKey,
	adblockSiteHost,
	isAdblockAllowlisted,
	nextAdblockAllowlist,
	normalizeAdblockListIds,
	normalizeAdblockMode,
	normalizeAllowlist,
	readAdblockCustomFilters,
	readAdblockLists,
	readAdblockMode,
} from './settings';

export type AdblockStatus = {
	mode: AdblockMode;
	networkRules: number;
	cosmeticRules: number;
	loadedLists: readonly string[];
	failedLists: readonly string[];
	updating: boolean;
	lastUpdated?: number;
	blockedRequests: number;
};

export type AdblockSiteStats = {
	host: string;
	allowlisted: boolean;
	blockedRequests: number;
	mode: AdblockMode;
	enabled: boolean;
};

const engine = new AdblockEngine();
const listTexts = new Map<string, string>();
const blockedRequestsByHost = new Map<string, number>();
let baseCompiled = false;
let updating = false;
let failedLists: string[] = [];
let lastUpdated: number | undefined;
let blockedRequests = 0;
let initializePromise: Promise<void> | undefined;
let updatePromise: Promise<void> | undefined;
let updateRequested = false;
const listeners = new Set<(status: AdblockStatus) => void>();
const requestListeners = new Set<(host: string) => void>();

function ensureBaseCompiled(): void {
	if (baseCompiled) return;
	baseCompiled = true;
	rebuildEngine();
}

function rebuildEngine(): void {
	const enabled = new Set(readAdblockLists());
	const texts: string[] = [starterRules];
	for (const list of adblockFilterLists) {
		if (!enabled.has(list.id)) continue;
		const text = listTexts.get(list.id);
		if (text) texts.push(text);
	}
	const custom = readAdblockCustomFilters();
	if (custom.trim()) texts.push(custom);
	engine.compile(texts.join('\n'));
}

function notifyAdblock(): void {
	const status = getAdblockStatus();
	for (const listener of [...listeners]) {
		try {
			listener(status);
		} catch {}
	}
}

function notifyAdblockRequests(host: string): void {
	for (const listener of [...requestListeners]) {
		try {
			listener(host);
		} catch {}
	}
}

export function getAdblockStatus(): AdblockStatus {
	ensureBaseCompiled();
	const enabled = readAdblockLists();
	const loadedLists = adblockFilterLists
		.filter((list) => enabled.includes(list.id) && listTexts.has(list.id))
		.map((list) => list.id);
	const failed = adblockFilterLists
		.filter((list) => enabled.includes(list.id) && failedLists.includes(list.id))
		.map((list) => list.id);
	const status: AdblockStatus = {
		mode: readAdblockMode(),
		networkRules: engine.networkRuleCount,
		cosmeticRules: engine.cosmeticRuleCount,
		loadedLists,
		failedLists: failed,
		updating,
		blockedRequests,
	};
	if (lastUpdated !== undefined) status.lastUpdated = lastUpdated;
	return status;
}

export function subscribeAdblock(listener: (status: AdblockStatus) => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function getAdblockSiteStats(url: string): AdblockSiteStats {
	const host = adblockSiteHost(url);
	const allowlisted = isAdblockAllowlisted(url);
	const mode = readAdblockMode();
	return {
		host,
		allowlisted,
		blockedRequests: host ? (blockedRequestsByHost.get(host) ?? 0) : 0,
		mode,
		enabled: mode !== 'off' && !allowlisted,
	};
}

export function subscribeAdblockRequests(listener: (host: string) => void): () => void {
	requestListeners.add(listener);
	return () => {
		requestListeners.delete(listener);
	};
}

async function loadCachedLists(): Promise<{ changed: boolean; needsUpdate: boolean }> {
	const enabled = new Set(readAdblockLists());
	let changed = false;
	let needsUpdate = false;
	let newest = 0;
	for (const list of adblockFilterLists) {
		if (!enabled.has(list.id)) continue;
		const cached = await readCachedList(list);
		if (!cached) {
			needsUpdate = true;
			continue;
		}
		if (listTexts.get(list.id) !== cached.text) {
			listTexts.set(list.id, cached.text);
			changed = true;
		}
		if (cached.fetched > newest) newest = cached.fetched;
		if (!cached.fetched || Date.now() - cached.fetched > adblockCacheTtl) {
			needsUpdate = true;
		}
	}
	if (newest > 0) lastUpdated = Math.max(lastUpdated ?? 0, newest);
	return { changed, needsUpdate };
}

export function initializeAdblock(): Promise<void> {
	if (initializePromise) return initializePromise;
	try {
		ensureBaseCompiled();
	} catch {}
	initializePromise = (async () => {
		try {
			notifyAdblock();
			const { changed, needsUpdate } = await loadCachedLists();
			if (changed) {
				rebuildEngine();
				notifyAdblock();
			}
			if (needsUpdate) {
				await startupSettled();
				await updateAdblockLists();
			}
		} catch {}
	})();
	return initializePromise;
}

async function runUpdateAdblockLists(): Promise<void> {
	ensureBaseCompiled();
	updating = true;
	const enabled = new Set(readAdblockLists());
	const failed: string[] = [];
	let fetchedAny = false;
	notifyAdblock();
	try {
		for (const list of adblockFilterLists) {
			if (!enabled.has(list.id)) continue;
			try {
				const text = await fetchListText(list);
				listTexts.set(list.id, text);
				fetchedAny = true;
			} catch {
				failed.push(list.id);
				if (!listTexts.has(list.id)) {
					const cached = await readCachedList(list);
					if (cached) listTexts.set(list.id, cached.text);
				}
			}
		}
		failedLists = failed;
		if (fetchedAny) lastUpdated = Date.now();
		rebuildEngine();
	} catch {
		failedLists = failed;
	} finally {
		updating = false;
		notifyAdblock();
	}
}

export function updateAdblockLists(): Promise<void> {
	if (updatePromise) {
		updateRequested = true;
		return updatePromise;
	}
	updatePromise = (async () => {
		try {
			do {
				updateRequested = false;
				await runUpdateAdblockLists();
			} while (updateRequested);
		} catch {
		} finally {
			updatePromise = undefined;
		}
	})();
	return updatePromise;
}

export function reloadAdblock(): void {
	listTexts.clear();
	failedLists = [];
	lastUpdated = undefined;
	blockedRequests = 0;
	blockedRequestsByHost.clear();
	baseCompiled = true;
	rebuildEngine();
	notifyAdblock();
}

export function adblockBlocksRequest(url: string, context?: AdblockRequestContext): boolean {
	ensureBaseCompiled();
	if (readAdblockMode() === 'off') return false;
	const siteUrl = isTopLevelNavigation(context) ? url : context?.sourceUrl || url;
	if (isAdblockAllowlisted(siteUrl)) return false;
	const blocked = engine.matches(url, context);
	if (!blocked) return false;
	blockedRequests++;
	const host = adblockSiteHost(siteUrl);
	if (host) {
		blockedRequestsByHost.set(host, (blockedRequestsByHost.get(host) ?? 0) + 1);
		notifyAdblockRequests(host);
	}
	return true;
}

export function adblockCosmeticStyle(url: string): string {
	ensureBaseCompiled();
	const mode = readAdblockMode();
	if (mode === 'off' || mode === 'basic') return '';
	if (isAdblockAllowlisted(url)) return '';
	return engine.cosmeticStyle(url, mode);
}

export function writeAdblockMode(mode: AdblockMode): void {
	writeSetting(adblockModeKey, normalizeAdblockMode(mode));
	notifyAdblock();
}

export function writeAdblockLists(ids: readonly string[]): void {
	const filtered = normalizeAdblockListIds(Array.isArray(ids) ? ids : []);
	writeSetting(adblockListsKey, JSON.stringify(filtered));

	const enabled = new Set(filtered);
	for (const id of [...listTexts.keys()]) {
		if (!enabled.has(id)) listTexts.delete(id);
	}
	baseCompiled = true;
	rebuildEngine();
	notifyAdblock();
}

export function writeAdblockCustomFilters(text: string): void {
	writeSetting(adblockCustomFiltersKey, typeof text === 'string' ? text : '');
	baseCompiled = true;
	rebuildEngine();
	notifyAdblock();
}

export function writeAdblockAllowlist(domains: readonly string[]): void {
	writeSetting(adblockAllowlistKey, JSON.stringify(normalizeAllowlist(domains)));
	notifyAdblock();
}

export function setAdblockAllowlisted(url: string, allowlisted: boolean): boolean {
	const next = nextAdblockAllowlist(url, allowlisted);
	if (!next) return false;
	writeAdblockAllowlist(next);
	return allowlisted;
}
