import { scrambleText } from '../../shared/text-scramble';
import { engines } from '../../browser/address';
import { storage } from '../../shared/storage';
import {
	choicePreferences,
	togglePreferences,
	type TogglePreferenceKey,
} from '../../shared/preferences';
import {
	tabSleepChoices,
	tabSleepDefaultChoice,
	tabSleepPinnedChoices,
	tabSleepPinnedKey,
	tabSleepTimeKey,
} from '../../tabs/sleep';
import { dataSettingKeys, type DataSettingKey } from '../data-transfer/model';
import { routes } from '../../pages/routes';

export type Actions = {
	open: (value: string) => void;
	changed: () => void;
};

export type Setting = {
	key: string;
	label: string;
	choices: readonly string[];
	fallback?: string;
	toggle?: TogglePreferenceKey;
};
export const settings: { title: string; fields: Setting[] }[] = [
	{
		title: routes.settings.cards.browser,
		fields: [
			{ key: 'engine', ...choicePreferences.engine, choices: engines },
			{
				key: 'searchSuggestions',
				label: togglePreferences.searchSuggestions.label,
				choices: [],
				toggle: 'searchSuggestions',
			},
			{ key: 'layout', ...choicePreferences.layout },
			{ key: 'newtab', ...choicePreferences.newtab },
			{
				key: tabSleepTimeKey,
				label: 'Sleep tabs',
				choices: tabSleepChoices,
				fallback: tabSleepDefaultChoice,
			},
			{
				key: tabSleepPinnedKey,
				label: 'Sleep pinned tabs',
				choices: tabSleepPinnedChoices,
			},
		],
	},
];

export function focusAction(parent: HTMLElement, label: string) {
	const target = Array.from(
		parent.querySelectorAll<HTMLButtonElement>('.nuggets-page-button'),
	).find((item) => item.textContent === label || item.textContent === scrambleText(label));
	target?.focus();
}

const keptOnReset: ReadonlySet<DataSettingKey> = new Set([
	'bookmarkFolders',
	'splitRatio',
	'splitLayout',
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
]);

const resetOnlyKeys = ['customThemes', 'themePreset', 'accent'];

export function resetStoredSettings() {
	for (const key of dataSettingKeys) if (!keptOnReset.has(key)) delete storage[key];
	for (const key of resetOnlyKeys) delete storage[key];
	for (const key of Object.keys(storage)) if (key.startsWith('flag:')) delete storage[key];
}

type DataTool = {
	label: string;
	symbol: string;
	keywords?: string;
};

export const dataTools = [
	{ label: 'Export data', symbol: 'file-down', keywords: 'export import backup data' },
	{ label: 'Import data', symbol: 'file-up', keywords: 'export import backup data' },
	{ label: 'Clear browsing data', symbol: 'trash', keywords: 'cookies site data sign out' },
	{ label: 'Reset settings', symbol: 'restore' },
] as const satisfies readonly DataTool[];

export type DataToolLabel = (typeof dataTools)[number]['label'];
