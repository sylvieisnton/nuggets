import { toThemeData } from '../../appearance/theme-presets';
import { normalizeFolders, readBookmarkFolders } from '../../library/bookmarks';
import { customThemesKey, readCustomThemes } from '../../appearance/custom-themes';
import { invalidateHistoryUndo } from '../../library/history-undo';
import { storage, compactIcons, readEntries, type Entry } from '../../shared/storage';
import {
	dataImportSectionLabels,
	dataSectionKeys,
	dataSettingKeys,
	maxTransferEntries,
	presentSections,
	type AppliedDataCounts,
	type DataImportMode,
	type DataImportOptions,
	type DataImportPreview,
	type DataImportSection,
	type DataSectionKey,
	type NuggetsData,
} from './model';
import { isRecord, errorMessage } from '../../shared/utils';
import {
	mergeEntries,
	mergeShortcuts,
	mergeThemes,
	normalizeThemes,
	sectionLimit,
	type MergeResult,
} from './merge';
import {
	normalizeAllEntries,
	normalizeAllShortcuts,
	normalizeEntries,
	normalizeShortcuts,
	readStoredArray,
	validSettingValue,
} from './parse';

interface Section {
	readonly storageKey: string;
	readonly incoming: (values: readonly unknown[]) => readonly unknown[];
	readonly stored: () => readonly unknown[];
	readonly merge: (values: readonly unknown[]) => MergeResult<unknown>;
}

function section<T>(
	storageKey: string,
	incoming: (values: readonly unknown[]) => T[],
	stored: () => T[],
	merge: (current: T[], added: T[]) => MergeResult<T>,
): Section {
	return { storageKey, incoming, stored, merge: (values) => merge(stored(), incoming(values)) };
}

function entrySection(key: 'bookmarks' | 'history' | 'downloads'): Section {
	return section(
		key,
		normalizeEntries,
		() => normalizeAllEntries(key === 'history' ? readEntries(key) : readStoredArray(key)),
		(current, added) => mergeEntries(current, added, key, sectionLimit(key)),
	);
}

const dataSections: Record<DataSectionKey, Section> = {
	bookmarks: entrySection('bookmarks'),
	history: entrySection('history'),
	downloads: entrySection('downloads'),
	shortcuts: section(
		'shortcuts',
		normalizeShortcuts,
		() => normalizeAllShortcuts(readStoredArray('shortcuts')),
		(current, added) => mergeShortcuts(current, added, sectionLimit('shortcuts')),
	),
	customThemes: section(
		customThemesKey,
		(values) => normalizeThemes(values, maxTransferEntries),
		() => readCustomThemes().map(toThemeData),
		(current, added) => mergeThemes(current, added, sectionLimit('customThemes')),
	),
};

function countIncomingSettings(value: unknown): number {
	if (!isRecord(value)) return 0;
	let count = 0;
	for (const key of dataSettingKeys) {
		if (Object.hasOwn(value, key) && validSettingValue(key, value[key]) !== undefined) count++;
	}
	return count;
}

function countCurrentSettings(): number {
	let count = 0;
	for (const key of dataSettingKeys) {
		if (typeof storage[key] === 'string') count++;
	}
	return count;
}

export function previewDataImport(
	data: NuggetsData,
	mode: DataImportMode = 'merge',
): DataImportPreview[] {
	const source = (isRecord(data) ? data : {}) as Record<string, unknown>;
	const presence = presentSections.get(data);
	const sections: ReadonlySet<DataSectionKey> =
		presence?.sections ?? new Set(dataSectionKeys.filter((key) => Object.hasOwn(source, key)));
	const settingsPresent = presence ? presence.settings : Object.hasOwn(source, 'settings');
	const preview: DataImportPreview[] = [];
	for (const section of dataSectionKeys) {
		if (!sections.has(section)) continue;
		preview.push({
			section,
			label: dataImportSectionLabels[section],
			incoming: incomingCount(section, source[section]),
			current: dataSections[section].stored().length,
			dropped: mode === 'merge' ? droppedIncomingCount(section, source[section]) : 0,
		});
	}
	if (settingsPresent) {
		preview.push({
			section: 'settings',
			label: dataImportSectionLabels.settings,
			incoming: countIncomingSettings(source.settings),
			current: countCurrentSettings(),
			dropped: 0,
		});
	}
	return preview;
}

function incomingCount(key: DataSectionKey, value: unknown): number {
	return Array.isArray(value) ? dataSections[key].incoming(value).length : 0;
}

function droppedIncomingCount(key: DataSectionKey, value: unknown): number {
	return Array.isArray(value) ? dataSections[key].merge(value).dropped : 0;
}

function parseFoldersSetting(value: string): string[] {
	try {
		const parsed: unknown = JSON.parse(value);
		return Array.isArray(parsed) ? normalizeFolders(parsed) : [];
	} catch {
		return [];
	}
}

export function applyDataImport(
	data: NuggetsData,
	options: DataImportOptions = {},
): AppliedDataCounts {
	const source = (isRecord(data) ? data : {}) as {
		bookmarks?: unknown;
		history?: unknown;
		downloads?: unknown;
		shortcuts?: unknown;
		customThemes?: unknown;
		settings?: unknown;
	};
	const sections: ReadonlySet<DataSectionKey> =
		presentSections.get(data)?.sections ??
		new Set(dataSectionKeys.filter((key) => Object.hasOwn(source, key)));
	const list = (key: DataSectionKey): readonly unknown[] => {
		const value = source[key];
		return Array.isArray(value) ? value : [];
	};
	const mode: DataImportMode = options.mode === 'merge' ? 'merge' : 'replace';
	const skippedSections = new Set<DataImportSection>(options.skipSections ?? []);
	const writes: { key: string; value: string }[] = [];
	const counts: AppliedDataCounts = {
		bookmarks: 0,
		history: 0,
		downloads: 0,
		shortcuts: 0,
		customThemes: 0,
		settings: 0,
	};

	let historyApplied = false;
	for (const key of dataSectionKeys) {
		if (!sections.has(key) || skippedSections.has(key)) continue;
		const { storageKey, incoming, merge } = dataSections[key];
		const items = mode === 'merge' ? merge(list(key)).items : incoming(list(key));
		const stored = key === 'history' ? compactIcons(items as Entry[]) : items;
		writes.push({ key: storageKey, value: JSON.stringify(stored) });
		counts[key] = items.length;
		if (key === 'history') historyApplied = true;
	}

	const skippedSettings = new Set(options.skipSettings ?? []);
	const sourceSettings = source.settings;
	if (!skippedSections.has('settings') && isRecord(sourceSettings)) {
		for (const key of dataSettingKeys) {
			if (skippedSettings.has(key)) continue;
			if (!Object.hasOwn(sourceSettings, key)) continue;
			const value = validSettingValue(key, sourceSettings[key]);
			if (value === undefined) continue;
			if (mode === 'merge') {
				if (key === 'bookmarkFolders') {
					const folders = normalizeFolders([
						...readBookmarkFolders(),
						...parseFoldersSetting(value),
					]);
					writes.push({ key, value: JSON.stringify(folders) });
					counts.settings++;
					continue;
				}
				if (storage[key] !== undefined) continue;
			}
			writes.push({ key, value });
			counts.settings++;
		}
	}

	const applied: { key: string; previous: string | undefined }[] = [];
	try {
		for (const { key, value } of writes) {
			const previous = storage[key];
			storage[key] = value;
			applied.push({ key, previous });
		}
	} catch (error) {
		const rollbackErrors: string[] = [];
		for (let index = applied.length - 1; index >= 0; index--) {
			const { key } = applied[index];
			try {
				delete storage[key];
			} catch (rollbackError) {
				rollbackErrors.push(`${key}: ${errorMessage(rollbackError)}`);
			}
		}
		for (let index = applied.length - 1; index >= 0; index--) {
			const { key, previous } = applied[index];
			if (previous === undefined) continue;
			try {
				storage[key] = previous;
			} catch (rollbackError) {
				rollbackErrors.push(`${key}: ${errorMessage(rollbackError)}`);
			}
		}
		if (rollbackErrors.length > 0) {
			throw new Error(
				`Import failed (${errorMessage(error)}) and rollback failed: ${rollbackErrors.join('; ')}`,
				{ cause: error },
			);
		}
		throw error;
	}
	if (historyApplied) invalidateHistoryUndo();
	return counts;
}
