import { readEntries } from '../shared/storage';
import { isHttpUrl } from '../shared/utils';

type SuggestionSource = 'history' | 'bookmark' | 'tab';

type SuggestionEntry = { url: string; title: string; visits?: number };

type OpenTab = SuggestionEntry & { select: () => void };

export type AddressSuggestion = {
	url: string;
	title: string;
	source: SuggestionSource;
	select?: () => void;
};

export type SuggestionSources = {
	history?: readonly SuggestionEntry[];
	bookmarks?: readonly SuggestionEntry[];
	shortcuts?: readonly SuggestionEntry[];
	tabs?: readonly OpenTab[];
};

export const defaultSuggestionLimit = 6;
const emptyQueryHistoryLimit = 5;

export function readSuggestionSources(): SuggestionSources {
	return {
		history: readEntries('history'),
		bookmarks: readEntries('bookmarks'),
		shortcuts: readEntries('shortcuts'),
	};
}

function isInternal(url: string): boolean {
	return /^(?:nuggets|chrome):/i.test(url);
}

function isAllowedUrl(url: string): boolean {
	if (isInternal(url)) return /^(?:nuggets|chrome):\/\//i.test(url);
	return isHttpUrl(url);
}

type Candidate = {
	url: string;
	title: string;
	source: SuggestionSource;
	order: number;
	visits: number;
};

function collect(
	entries: readonly SuggestionEntry[] | undefined,
	source: SuggestionSource,
	startOrder: number,
	allowInternal: boolean,
): Candidate[] {
	if (!Array.isArray(entries)) return [];
	const result: Candidate[] = [];
	let order = startOrder;
	for (const entry of entries) {
		if (!entry || typeof entry !== 'object') continue;
		if (typeof entry.url !== 'string') continue;
		const url = entry.url.trim();
		if (!url || !isAllowedUrl(url)) continue;
		if (isInternal(url) && !allowInternal) continue;
		const title = typeof entry.title === 'string' && entry.title.trim() ? entry.title : url;
		result.push({ url, title, source, order, visits: entry.visits ?? 1 });
		order += 1;
	}
	return result;
}

function scoreCandidate(candidate: Candidate, query: string): number {
	const title = candidate.title.toLowerCase();
	const url = candidate.url.toLowerCase();
	const stripped = url.replace(/^https?:\/\/(?:www\.)?/, '');
	let score = 0;
	if (title === query) score = Math.max(score, 100);
	if (title.startsWith(query)) score = Math.max(score, 80);
	if (url.startsWith(query) || stripped.startsWith(query)) score = Math.max(score, 60);
	if (title.includes(query)) score = Math.max(score, 40);
	if (url.includes(query)) score = Math.max(score, 20);
	return score;
}

export function suggestAddress(
	query: string,
	sources: SuggestionSources = readSuggestionSources(),
	limit = defaultSuggestionLimit,
): AddressSuggestion[] {
	const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : defaultSuggestionLimit;
	if (max === 0) return [];
	const trimmed = query.trim();
	const lower = trimmed.toLowerCase();
	const allowInternal = /^(?:nuggets|chrome):\/\//i.test(trimmed);

	const history = collect(sources.history, 'history', 0, allowInternal);
	const bookmarks = collect(sources.bookmarks, 'bookmark', 0, allowInternal);
	const shortcuts = collect(sources.shortcuts, 'bookmark', bookmarks.length, allowInternal).map(
		(entry, index) => ({ ...entry, order: bookmarks.length + 1000 + index }),
	);

	const openTabs = new Map<string, OpenTab>();
	for (const tab of lower ? (sources.tabs ?? []) : []) openTabs.set(tab.url, tab);
	const tabs = collect([...openTabs.values()], 'tab', 0, allowInternal);

	const results: AddressSuggestion[] = [];
	const seen = new Set<string>();
	const push = (candidate: Candidate) => {
		if (results.length >= max || seen.has(candidate.url)) return;
		seen.add(candidate.url);
		const { url, title } = candidate;
		const tab = openTabs.get(url);
		results.push(
			tab
				? { url, title, source: 'tab', select: tab.select }
				: { url, title, source: candidate.source },
		);
	};

	if (!lower) {
		const historyLimit = Math.min(emptyQueryHistoryLimit, max);
		let historyCount = 0;
		for (const candidate of history) {
			if (historyCount >= historyLimit) break;
			if (seen.has(candidate.url)) continue;
			seen.add(candidate.url);
			results.push({ url: candidate.url, title: candidate.title, source: candidate.source });
			historyCount += 1;
		}
		for (const candidate of [...bookmarks, ...shortcuts]) push(candidate);
		return results;
	}

	const priority: Record<SuggestionSource, number> = { tab: 0, bookmark: 1, history: 2 };
	const scored = [...tabs, ...history, ...bookmarks, ...shortcuts]
		.map((candidate) => ({ candidate, score: scoreCandidate(candidate, lower) }))
		.filter(({ score }) => score > 0)
		.sort((a, b) => {
			if (a.score !== b.score) return b.score - a.score;
			const sourceDiff = priority[a.candidate.source] - priority[b.candidate.source];
			if (sourceDiff !== 0) return sourceDiff;
			if (a.candidate.visits !== b.candidate.visits) {
				return b.candidate.visits - a.candidate.visits;
			}
			return a.candidate.order - b.candidate.order;
		});
	for (const { candidate } of scored) push(candidate);
	return results;
}

export function inlineCompletion(
	typed: string,
	sources: SuggestionSources = readSuggestionSources(),
): string | undefined {
	const lower = typed.toLowerCase();
	if (!lower || /\s/.test(lower) || lower.includes('://')) return undefined;
	const entries = [
		...collect(sources.bookmarks, 'bookmark', 0, false),
		...collect(sources.history, 'history', 0, false),
	];
	let best: { text: string; weight: number } | undefined;
	for (const entry of entries) {
		if (!entry.url.startsWith('https://')) continue;
		const full = entry.url.slice('https://'.length);
		const address = lower.startsWith('www.') ? full : full.replace(/^www\./, '');
		if (!address.toLowerCase().startsWith(lower)) continue;
		const slash = address.indexOf('/');
		const host = slash === -1 ? address : address.slice(0, slash);
		const text = lower.includes('/') ? address.replace(/\/$/, '') : host;
		if (text.length <= typed.length) continue;
		const weight = entry.visits + (entry.source === 'bookmark' ? 5 : 0);
		if (!best || weight > best.weight) best = { text, weight };
	}
	return best && typed + best.text.slice(typed.length);
}
