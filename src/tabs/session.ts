export const sessionKey = 'session';

export const sessionVersion = 1;
export const maxSessionTabs = 50;
export const maxClosedTabs = 40;

import { clampZoom } from '../settings/zoom';
import { normalizeGroupId, normalizeSessionGroups, type SessionGroup } from './groups';
import { isHttpUrl } from '../shared/utils';

type SessionTab = {
	url: string;
	title?: string;
	pinned?: boolean;
	zoom?: number;
	group?: string;
};

type SessionClosedTab = SessionTab & {
	index: number;
	closedAt: number;
};

export type BrowserSession = {
	version: typeof sessionVersion;
	tabs: SessionTab[];
	active: number;
	closed?: SessionClosedTab[];
	groups?: SessionGroup[];
	splits?: [number, number][];
	split?: [number, number];
};

type SavedPage = {
	url: string;
	title: string;
};

type SavedTabSession = {
	page: SavedPage;
	favicon?: string;
	faviconData?: string;
	visitTime?: number;
	diverged?: boolean;
};

export function isSessionUrl(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	if (value === '') return true;
	if (/^(?:nuggets|chrome):\/\//i.test(value)) return true;
	return isHttpUrl(value);
}

function normalizeTitle(title: unknown, url: string): string {
	if (typeof title === 'string' && title.trim()) return title;
	return url || 'New Tab';
}

function normalizeTab(value: unknown): SessionTab | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const candidate = value as Record<string, unknown>;
	if (!isSessionUrl(candidate.url)) return undefined;
	const pinned = candidate.pinned === true;
	const tab: SessionTab = {
		url: candidate.url,
		title: normalizeTitle(candidate.title, candidate.url),
		pinned,
	};
	if (!pinned) {
		const group = normalizeGroupId(candidate.group);
		if (group) tab.group = group;
	}
	if (
		typeof candidate.zoom === 'number' &&
		Number.isFinite(candidate.zoom) &&
		candidate.zoom !== 1
	) {
		tab.zoom = clampZoom(candidate.zoom);
	}
	return tab;
}

function normalizeClosedTab(value: unknown): SessionClosedTab | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const candidate = value as Record<string, unknown>;
	if (!isSessionUrl(candidate.url)) return undefined;
	const index =
		typeof candidate.index === 'number' &&
		Number.isInteger(candidate.index) &&
		candidate.index >= 0
			? candidate.index
			: 0;
	const closedAt =
		typeof candidate.closedAt === 'number' && Number.isFinite(candidate.closedAt)
			? candidate.closedAt
			: 0;
	return {
		url: candidate.url,
		title: normalizeTitle(candidate.title, candidate.url),
		pinned: candidate.pinned === true,
		index,
		closedAt,
	};
}

export function normalizeSession(value: unknown): BrowserSession | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const candidate = value as Record<string, unknown>;
	if (candidate.version !== sessionVersion) return undefined;
	if (!Array.isArray(candidate.tabs)) return undefined;
	const tabs: SessionTab[] = [];
	const normalizedIndex = new Map<number, number>();
	for (const [index, value] of candidate.tabs.entries()) {
		if (tabs.length >= maxSessionTabs) break;
		const tab = normalizeTab(value);
		if (!tab) continue;
		normalizedIndex.set(index, tabs.length);
		tabs.push(tab);
	}
	const rawActive = candidate.active;
	const active =
		typeof rawActive === 'number' && Number.isInteger(rawActive)
			? (normalizedIndex.get(rawActive) ?? 0)
			: 0;
	const closed = Array.isArray(candidate.closed)
		? candidate.closed
				.map(normalizeClosedTab)
				.filter((tab): tab is SessionClosedTab => tab !== undefined)
				.slice(-maxClosedTabs)
		: [];
	const savedGroups = normalizeSessionGroups(candidate.groups);
	const groupIds = new Set(savedGroups.map((group) => group.id));
	for (const tab of tabs) {
		if (tab.group && !groupIds.has(tab.group)) delete tab.group;
	}
	const usedGroupIds = new Set(
		tabs.map((tab) => tab.group).filter((id): id is string => id !== undefined),
	);
	const groups = savedGroups.filter((group) => usedGroupIds.has(group.id));
	const session: BrowserSession = { version: sessionVersion, tabs, active, closed };
	if (groups.length) session.groups = groups;
	const rawSplits = Array.isArray(candidate.splits)
		? candidate.splits
		: Array.isArray(candidate.split)
			? [candidate.split]
			: [];
	const paired = new Set<number>();
	const splits: [number, number][] = [];
	for (const value of rawSplits) {
		if (!Array.isArray(value) || value.length !== 2) continue;
		const [firstOriginal, secondOriginal] = value as [unknown, unknown];
		const first =
			typeof firstOriginal === 'number' && Number.isInteger(firstOriginal)
				? normalizedIndex.get(firstOriginal)
				: undefined;
		const second =
			typeof secondOriginal === 'number' && Number.isInteger(secondOriginal)
				? normalizedIndex.get(secondOriginal)
				: undefined;
		if (first === undefined || second === undefined || first === second) continue;
		if (paired.has(first) || paired.has(second)) continue;
		paired.add(first);
		paired.add(second);
		splits.push([first, second]);
	}
	if (splits.length) session.splits = splits;
	return session;
}

export function parseSession(raw: string | null | undefined): BrowserSession | undefined {
	if (typeof raw !== 'string' || !raw.trim()) return undefined;
	try {
		return normalizeSession(JSON.parse(raw));
	} catch {
		return undefined;
	}
}

export function serializeSession(session: BrowserSession): string {
	return JSON.stringify(
		normalizeSession(session) ?? { version: sessionVersion, tabs: [], active: 0, closed: [] },
	);
}

export function failedLoadSession(
	session: SavedTabSession,
	fallbackPage: SavedPage,
): { session: SavedTabSession; sleeping: boolean } {
	if (!session.page.url) {
		return { session: { page: fallbackPage }, sleeping: false };
	}
	return {
		session: {
			page: session.page,
			favicon: session.favicon,
			faviconData: session.faviconData,
			visitTime: session.visitTime,
			diverged: session.diverged,
		},
		sleeping: true,
	};
}
