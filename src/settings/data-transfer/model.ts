import { historyLimit } from '../../library/history-undo';
import type { ThemeData } from '../../appearance/theme-presets';
import type { Entry } from '../../shared/storage';

export const DATA_VERSION = 2;

export const dataFilename = 'nuggets-data.json';

export const maxTransferEntries = 5000;

export const maxHistoryEntries = historyLimit;
export const maxDownloadEntries = 250;
export const maxShortcutEntries = 60;

export const dataSettingKeys = [
	'engine',
	'layout',
	'bar',
	'bookmarkFolders',
	'theme',
	'themeMode',
	'themeBackground',
	'themeImage',
	'themeColor',
	'themeColorLight',
	'tiles',
	'clock',
	'record',
	'newtab',
	'motion',
	'downloadNotify',
	'searchSuggestions',
	'roundedCorners',
	'compactTabs',
	'doubleClickCloseTab',
	'tabSleepTime',
	'tabSleepPinned',
	'tabRail',
	'tabRailWidth',
	'splitRatio',
	'splitLayout',
	'tabMenuSections',
	'pageSidebar',
	'gamesSidebar',
	'blockedHosts',
	'adblockMode',
	'adblockLists',
	'adblockCustomFilters',
	'adblockAllowlist',
	'cloakTabDisguise',
	'cloakTabPreset',
	'cloakTabTitle',
	'cloakTabSiteUrl',
	'cloakTabSiteIcon',
	'cloakTabAwayOnly',
	'cloakPanicEnabled',
	'cloakPanicCombo',
	'cloakPanicUrl',
	'leaveConfirm',
	'wispServer',
	'gameFavorites',
	'gameRecent',
	'gameCollections',
	'gamePlaytime',
	'gameHidden',
	'gameVolume',
	'zoomSites',
	'mutedSites',
	'readerSettings',
	'customEngines',
] as const;

export type DataSettingKey = (typeof dataSettingKeys)[number];

export const dataSectionKeys = [
	'bookmarks',
	'history',
	'downloads',
	'shortcuts',
	'customThemes',
] as const;

export type DataSectionKey = (typeof dataSectionKeys)[number];

export const dataImportSections = [...dataSectionKeys, 'settings'] as const;

export type DataImportSection = (typeof dataImportSections)[number];

export const dataImportSectionLabels: Record<DataImportSection, string> = {
	bookmarks: 'Bookmarks',
	history: 'History',
	downloads: 'Downloads',
	shortcuts: 'Shortcuts',
	customThemes: 'Custom themes',
	settings: 'Settings',
};

export interface DataEntry extends Entry {
	size?: number;
	folder?: string;
}

export interface DataShortcut {
	title: string;
	url: string;
}

export interface NuggetsData {
	version: number;
	exportedAt: string;
	bookmarks: DataEntry[];
	history: DataEntry[];
	downloads: DataEntry[];
	shortcuts: DataShortcut[];
	customThemes: ThemeData[];
	settings: Record<string, string>;
}

export interface AppliedDataCounts {
	bookmarks: number;
	history: number;
	downloads: number;
	shortcuts: number;
	customThemes: number;
	settings: number;
}

export interface DataImportPreview {
	section: DataImportSection;
	label: string;
	incoming: number;
	current: number;
	dropped: number;
}

export type DataImportMode = 'merge' | 'replace';

export interface DataImportOptions {
	skipSettings?: readonly string[];
	skipSections?: readonly DataImportSection[];
	mode?: DataImportMode;
}

interface ParsedPresence {
	sections: ReadonlySet<DataSectionKey>;
	settings: boolean;
}

export const presentSections = new WeakMap<NuggetsData, ParsedPresence>();
