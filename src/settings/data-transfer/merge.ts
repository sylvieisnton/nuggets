import { normalizeCustomTheme } from '../../appearance/custom-themes';
import { toThemeData, type ThemeData } from '../../appearance/theme-presets';
import {
	type DataEntry,
	type DataSectionKey,
	type DataShortcut,
	maxDownloadEntries,
	maxHistoryEntries,
	maxShortcutEntries,
	maxTransferEntries,
} from './model';

export interface MergeResult<T> {
	items: T[];
	dropped: number;
}

export function sectionLimit(section: DataSectionKey): number {
	switch (section) {
		case 'bookmarks':
			return maxTransferEntries;
		case 'history':
			return maxHistoryEntries;
		case 'downloads':
			return maxDownloadEntries;
		case 'shortcuts':
			return maxShortcutEntries;
		case 'customThemes':
			return maxTransferEntries;
	}
}

function entryIdentity(section: 'bookmarks' | 'history' | 'downloads', entry: DataEntry): string {
	if (section === 'bookmarks') return entry.url;
	const time = typeof entry.time === 'number' && Number.isFinite(entry.time) ? entry.time : '';
	return `${entry.url}\u0000${time}`;
}

export function mergeEntries(
	current: readonly DataEntry[],
	incoming: readonly DataEntry[],
	section: 'bookmarks' | 'history' | 'downloads',
	limit: number,
): MergeResult<DataEntry> {
	const seen = new Set(current.map((entry) => entryIdentity(section, entry)));
	const uniqueIncoming: DataEntry[] = [];
	for (const entry of incoming) {
		const key = entryIdentity(section, entry);
		if (seen.has(key)) continue;
		seen.add(key);
		uniqueIncoming.push(entry);
	}
	const sortedIncoming =
		section === 'history' || section === 'downloads'
			? [...uniqueIncoming].sort((a, b) => (b.time ?? 0) - (a.time ?? 0))
			: uniqueIncoming;
	const capacity = Math.max(0, limit - current.length);
	const accepted = sortedIncoming.slice(0, capacity);
	const merged = [...current, ...accepted];
	if (section === 'history' || section === 'downloads') {
		merged.sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
	}
	return { items: merged, dropped: sortedIncoming.length - accepted.length };
}

function mergeLimited<T>(
	current: readonly T[],
	incoming: readonly T[],
	keyOf: (item: T) => string,
	limit: number,
): MergeResult<T> {
	const seen = new Set(current.map(keyOf));
	const uniqueIncoming: T[] = [];
	for (const item of incoming) {
		const key = keyOf(item);
		if (seen.has(key)) continue;
		seen.add(key);
		uniqueIncoming.push(item);
	}
	const capacity = Math.max(0, limit - current.length);
	const accepted = uniqueIncoming.slice(0, capacity);
	return { items: [...current, ...accepted], dropped: uniqueIncoming.length - accepted.length };
}

export function mergeShortcuts(
	current: readonly DataShortcut[],
	incoming: readonly DataShortcut[],
	limit: number,
): MergeResult<DataShortcut> {
	return mergeLimited(current, incoming, (shortcut) => shortcut.url, limit);
}

export function mergeThemes(
	current: readonly ThemeData[],
	incoming: readonly ThemeData[],
	limit: number,
): MergeResult<ThemeData> {
	return mergeLimited(current, incoming, (theme) => theme.name.toLowerCase(), limit);
}

export function normalizeThemes(values: readonly unknown[], limit: number): ThemeData[] {
	const themes: ThemeData[] = [];
	const seen = new Set<string>();
	for (const value of values) {
		if (themes.length >= limit) break;
		const theme = normalizeCustomTheme(value);
		if (!theme) continue;
		const key = theme.name.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		themes.push(toThemeData(theme));
	}
	return themes;
}
