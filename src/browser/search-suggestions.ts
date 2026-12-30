import { proxiedUrl } from '../proxy';
import { searchTemplate } from './address';

const endpoints: Record<string, string> = {
	Bing: 'https://api.bing.com/osjson.aspx?query=%s',
	Google: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s',
	DuckDuckGo: 'https://duckduckgo.com/ac/?type=list&q=%s',
	Brave: 'https://search.brave.com/api/suggest?q=%s',
};

export const searchSuggestionLimit = 4;
const maxQueryLength = 100;
const maxCachedQueries = 100;
const cached = new Map<string, readonly string[]>();

export function canSuggestSearches(query: string, engine: string, resolved: string): boolean {
	const value = query.trim();
	if (!value || value.length > maxQueryLength || !Object.hasOwn(endpoints, engine)) return false;
	return resolved === searchTemplate(engine).replace(/%s/g, encodeURIComponent(value));
}

export function parseSearchSuggestions(data: unknown): string[] {
	if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
	const items: string[] = [];
	for (const item of data[1]) {
		if (typeof item === 'string' && item.trim()) items.push(item.trim());
	}
	return [...new Set(items)];
}

export async function fetchSearchSuggestions(
	query: string,
	engine: string,
	signal: AbortSignal,
): Promise<readonly string[]> {
	const value = query.trim();
	const key = `${engine}\0${value}`;
	const known = cached.get(key);
	if (known) return known;
	const endpoint = endpoints[engine];
	if (!endpoint) return [];
	const target = await proxiedUrl(endpoint.replace('%s', encodeURIComponent(value)));
	if (!target || signal.aborted) return [];
	const response = await fetch(target, { credentials: 'omit', signal });
	if (!response.ok) return [];
	const suggestions = parseSearchSuggestions(await response.json());
	cached.set(key, suggestions);
	if (cached.size > maxCachedQueries) cached.delete(cached.keys().next().value!);
	return suggestions;
}
