import { toThemeData } from '../../appearance/theme-presets';
import { normalizeFolder } from '../../library/bookmarks';
import { readCustomThemes } from '../../appearance/custom-themes';
import { isValidCloakSiteIcon, normalizeSiteUrl } from '../cloak/model';
import { isStoredImageDataUrl, maxImageDataUrlLength } from '../../shared/image-data';
import { storage, readEntries } from '../../shared/storage';
import {
	DATA_VERSION,
	dataSectionKeys,
	dataSettingKeys,
	maxTransferEntries,
	presentSections,
	type DataEntry,
	type DataSectionKey,
	type DataShortcut,
	type NuggetsData,
} from './model';
import { isRecord, isHttpUrl, parseJson } from '../../shared/utils';
import { normalizeThemes } from './merge';

export function normalizePanicUrl(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	if (!trimmed || !isHttpUrl(trimmed)) return undefined;
	return new URL(trimmed).href;
}

export function validSettingValue(key: string, value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	if (key === 'cloakPanicUrl') return normalizePanicUrl(value);
	if (key === 'cloakTabSiteUrl') return normalizeSiteUrl(value);
	if (key === 'cloakTabSiteIcon') return isValidCloakSiteIcon(value) ? value : undefined;
	return value;
}

function isShortcutUrl(value: string): boolean {
	if (isHttpUrl(value)) return true;
	try {
		const url = new URL(value);
		return url.protocol === 'nuggets:' && Boolean(url.hostname);
	} catch {
		return false;
	}
}

function validFavicon(value: unknown): value is string {
	if (typeof value !== 'string' || value.length > maxImageDataUrlLength) return false;
	return isStoredImageDataUrl(value) || /^https?:\/\//i.test(value);
}

function normalizeEntry(value: unknown): DataEntry | undefined {
	if (!isRecord(value)) return undefined;
	const { title, url } = value;
	if (typeof title !== 'string' || typeof url !== 'string') return undefined;
	const trimmedUrl = url.trim();
	if (!isHttpUrl(trimmedUrl)) return undefined;
	const entry: DataEntry = { url: trimmedUrl, title };
	if (typeof value.time === 'number' && Number.isFinite(value.time)) entry.time = value.time;
	if (validFavicon(value.favicon)) entry.favicon = value.favicon;
	if (
		typeof value.visits === 'number' &&
		Number.isSafeInteger(value.visits) &&
		value.visits > 0
	) {
		entry.visits = value.visits;
	}
	if (typeof value.size === 'number' && Number.isFinite(value.size) && value.size >= 0) {
		entry.size = value.size;
	}
	const folder = normalizeFolder(value.folder);
	if (folder) entry.folder = folder;
	return entry;
}

function normalizeShortcut(value: unknown): DataShortcut | undefined {
	if (!isRecord(value)) return undefined;
	const { title, url } = value;
	if (typeof title !== 'string' || typeof url !== 'string') return undefined;
	const trimmedUrl = url.trim();
	if (!isShortcutUrl(trimmedUrl)) return undefined;
	return { title, url: trimmedUrl };
}

export function normalizeEntries(values: readonly unknown[]): DataEntry[] {
	const entries: DataEntry[] = [];
	for (const value of values) {
		if (entries.length >= maxTransferEntries) break;
		const entry = normalizeEntry(value);
		if (entry) entries.push(entry);
	}
	return entries;
}

export function normalizeAllEntries(values: readonly unknown[]): DataEntry[] {
	const entries: DataEntry[] = [];
	for (const value of values) {
		const entry = normalizeEntry(value);
		if (entry) entries.push(entry);
	}
	return entries;
}

export function normalizeShortcuts(values: readonly unknown[]): DataShortcut[] {
	const shortcuts: DataShortcut[] = [];
	for (const value of values) {
		if (shortcuts.length >= maxTransferEntries) break;
		const shortcut = normalizeShortcut(value);
		if (shortcut) shortcuts.push(shortcut);
	}
	return shortcuts;
}

export function normalizeAllShortcuts(values: readonly unknown[]): DataShortcut[] {
	const shortcuts: DataShortcut[] = [];
	for (const value of values) {
		const shortcut = normalizeShortcut(value);
		if (shortcut) shortcuts.push(shortcut);
	}
	return shortcuts;
}

export function readStoredArray(key: string): unknown[] {
	const raw = storage[key];
	if (typeof raw !== 'string') return [];
	const parsed = parseJson(raw);
	return Array.isArray(parsed) ? parsed : [];
}

function normalizeSettings(value: unknown): Record<string, string> {
	const settings: Record<string, string> = {};
	if (value === undefined) return settings;
	if (!isRecord(value)) throw new Error('Data file field "settings" must be an object.');
	for (const key of dataSettingKeys) {
		if (!Object.hasOwn(value, key)) continue;
		const item = validSettingValue(key, value[key]);
		if (item !== undefined) settings[key] = item;
	}
	return settings;
}

function parseSection<T>(
	record: Record<string, unknown>,
	key: DataSectionKey,
	normalize: (values: readonly unknown[]) => T[],
): T[] {
	const value = record[key];
	if (value === undefined) return [];
	if (!Array.isArray(value)) throw new Error(`Data file field "${key}" must be an array.`);
	return normalize(value);
}

export function exportData(): NuggetsData {
	const settings: Record<string, string> = {};
	for (const key of dataSettingKeys) {
		const value = storage[key];
		if (typeof value === 'string') settings[key] = value;
	}
	return {
		version: DATA_VERSION,
		exportedAt: new Date().toISOString(),
		bookmarks: normalizeEntries(readStoredArray('bookmarks')),
		history: normalizeEntries(readEntries('history')),
		downloads: normalizeEntries(readStoredArray('downloads')),
		shortcuts: normalizeShortcuts(readStoredArray('shortcuts')),
		customThemes: readCustomThemes().slice(0, maxTransferEntries).map(toThemeData),
		settings,
	};
}

export function parseDataImport(text: string): NuggetsData {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error('Data file is not valid JSON.');
	}
	if (!isRecord(parsed)) throw new Error('Data file must be a JSON object.');
	const version = parsed.version;
	if (
		typeof version !== 'number' ||
		!Number.isInteger(version) ||
		version < 0 ||
		version > DATA_VERSION
	) {
		throw new Error(`Unsupported data file version: ${String(version)}.`);
	}
	const recognized =
		Object.hasOwn(parsed, 'settings') ||
		dataSectionKeys.some((key) => Object.hasOwn(parsed, key));
	if (!recognized) {
		throw new Error('File is not a Nuggets data export.');
	}
	const sections = new Set<DataSectionKey>();
	for (const key of dataSectionKeys) {
		if (Object.hasOwn(parsed, key)) sections.add(key);
	}
	const data: NuggetsData = {
		version: DATA_VERSION,
		exportedAt:
			typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
		bookmarks: parseSection(parsed, 'bookmarks', normalizeEntries),
		history: parseSection(parsed, 'history', normalizeEntries),
		downloads: parseSection(parsed, 'downloads', normalizeEntries),
		shortcuts: parseSection(parsed, 'shortcuts', normalizeShortcuts),
		customThemes: parseSection(parsed, 'customThemes', (values) =>
			normalizeThemes(values, maxTransferEntries),
		),
		settings: normalizeSettings(parsed.settings),
	};
	presentSections.set(data, { sections, settings: Object.hasOwn(parsed, 'settings') });
	return data;
}
