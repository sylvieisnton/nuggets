import type { PaletteGroup, PaletteItem, PaletteItemType } from './types';

export const paletteGroupOrder: readonly PaletteItemType[] = [
	'tab',
	'bookmark',
	'history',
	'game',
	'page',
	'setting',
	'action',
];

export const paletteGroupTitles: Record<PaletteItemType, string> = {
	tab: 'Tabs',
	bookmark: 'Bookmarks',
	history: 'History',
	game: 'Games',
	page: 'Pages',
	setting: 'Settings',
	action: 'Actions',
};

export const paletteGroupLimit = 8;

function tokenScore(token: string, text: string): number | null {
	const index = text.indexOf(token);
	if (index !== -1) {
		const isPrefix = index === 0;
		const previous = index > 0 ? text[index - 1] : '';
		const boundary = isPrefix || /[^a-z0-9]/.test(previous);
		const base = isPrefix ? 1000 : boundary ? 800 : 500;
		return base + Math.min(token.length, 24) * 4 - Math.min(index, 100) * 2;
	}
	let cursor = 0;
	let first = -1;
	let previous = -1;
	let consecutive = 0;
	for (const character of token) {
		const found = text.indexOf(character, cursor);
		if (found === -1) return null;
		if (first === -1) first = found;
		if (previous !== -1 && found === previous + 1) consecutive += 1;
		previous = found;
		cursor = found + 1;
	}
	const span = previous - first + 1;
	const gaps = span - [...token].length;
	return Math.max(1, 200 + consecutive * 8 - Math.max(0, gaps) * 6 - Math.min(first, 100) * 2);
}

export function fuzzyScore(query: string, text: string): number | null {
	const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	if (!tokens.length) return 0;
	const haystack = text.toLowerCase();
	if (!haystack) return null;
	let total = 0;
	for (const token of tokens) {
		const score = tokenScore(token, haystack);
		if (score === null) return null;
		total += score;
	}
	return total;
}

export function scorePaletteItem(item: PaletteItem, query: string): number | null {
	const trimmed = query.trim().toLowerCase();
	if (!trimmed) return 0;
	const tokens = trimmed.split(/\s+/).filter(Boolean);
	const title = item.title.toLowerCase();
	const keywords = (item.keywords ?? []).map((keyword) => keyword.toLowerCase());
	const subtitle = item.subtitle?.toLowerCase() ?? '';
	let total = 0;
	for (const token of tokens) {
		let best: number | null = null;
		const consider = (text: string, weight: number) => {
			if (!text) return;
			const score = fuzzyScore(token, text);
			if (score === null) return;
			const weighted = score * weight;
			if (best === null || weighted > best) best = weighted;
		};
		consider(title, 1);
		for (const keyword of keywords) consider(keyword, 0.65);
		consider(subtitle, 0.55);
		if (best === null) return null;
		total += best;
	}
	if (title === trimmed) total += 600;
	else if (title.startsWith(trimmed)) total += 400;
	else if (keywords.includes(trimmed)) total += 300;
	return total - (item.penalty ?? 0);
}

export function searchPalette(
	items: readonly PaletteItem[],
	query: string,
	limitPerGroup = paletteGroupLimit,
): PaletteGroup[] {
	const seen = new Set<string>();
	const grouped = new Map<PaletteItemType, { item: PaletteItem; score: number }[]>();
	for (const item of items) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		const score = scorePaletteItem(item, query);
		if (score === null) continue;
		const entries = grouped.get(item.type) ?? [];
		entries.push({ item, score });
		grouped.set(item.type, entries);
	}
	const groups: (PaletteGroup & { best: number })[] = [];
	for (const type of paletteGroupOrder) {
		const entries = grouped.get(type);
		if (!entries?.length) continue;
		entries.sort(
			(a, b) =>
				b.score - a.score ||
				a.item.title.localeCompare(b.item.title) ||
				a.item.id.localeCompare(b.item.id),
		);
		const groupItems = entries.slice(0, limitPerGroup).map(({ item }) => item);
		if (!groupItems.length) continue;
		const best = entries[0]!.score;
		groups.push({ type, title: paletteGroupTitles[type], items: groupItems, best });
	}
	groups.sort((a, b) => b.best - a.best);
	return groups.map(({ type, title, items }) => ({ type, title, items }));
}

export function flattenPaletteGroups(groups: readonly PaletteGroup[]): PaletteItem[] {
	return groups.flatMap((group) => group.items);
}
