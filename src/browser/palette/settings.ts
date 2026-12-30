import { engines } from '../address';
import { availableThemeNames } from '../../appearance/custom-themes';
import type { Route } from '../../pages/routes';
import {
	choicePreferences,
	preferenceEnabled,
	setPreference,
	tabPreferenceLabels,
	togglePreferences,
	type TogglePreferenceKey,
} from '../../shared/preferences';
import { storage } from '../../shared/storage';
import {
	compactTabsEnabled,
	compactTabsKey,
	doubleClickCloseTabEnabled,
	doubleClickCloseTabKey,
	setTabPreference,
} from '../../tabs/preferences';
import {
	readThemeMode,
	saveThemeMode,
	themeModeLabels,
	themeModes,
} from '../../appearance/theme-mode';
import { wallpaperTheme } from '../../appearance/wallpaper';
import type { PaletteItem, PaletteOptions } from './types';

type SettingState = { value: boolean; label: string };

function settingItem(
	id: string,
	title: string,
	keywords: readonly string[],
	read: () => SettingState,
	write: (next: boolean) => void,
	options: PaletteOptions,
): PaletteItem {
	return {
		id: `setting:${id}`,
		type: 'setting',
		title,
		subtitle: read().label,
		keywords: ['setting', 'settings', 'toggle', ...keywords],
		icon: 'settings',
		run: () => {
			const current = read();
			write(!current.value);
			options.changed();
			const next = read();
			options.notice?.(`${title}: ${next.label}`);
		},
	};
}

function filterInternalSearch(query: string): void {
	if (typeof document === 'undefined') return;
	const tabId = document.querySelector<HTMLElement>('.tab.active')?.dataset.tabId;
	const host = tabId
		? document.querySelector<HTMLElement>(
				`#internal .nuggets-page-host[data-tab-id="${tabId}"]`,
			)
		: document.querySelector<HTMLElement>('#internal .nuggets-page-host:not([hidden])');
	const search = host?.querySelector<HTMLInputElement>('input[type="search"]');
	if (!search) return;
	search.value = query;
	search.dispatchEvent(new Event('input', { bubbles: true }));
}

function openFilteredPage(options: PaletteOptions, route: Route, query: string): void {
	options.openInternal(route);
	filterInternalSearch(query);
}

export function settingPaletteItems(options: PaletteOptions): PaletteItem[] {
	const items: PaletteItem[] = [];
	const toggle = (id: string, key: TogglePreferenceKey, keywords: readonly string[]) => {
		items.push(
			settingItem(
				id,
				togglePreferences[key].label,
				keywords,
				() => {
					const on = preferenceEnabled(key);
					return { value: on, label: on ? 'On' : 'Off' };
				},
				(next) => setPreference(key, next),
				options,
			),
		);
	};
	toggle('bookmarks-bar', 'bar', ['bookmarks', 'toolbar', 'bar']);
	toggle('history-recording', 'record', ['history', 'record', 'privacy']);
	toggle('download-notifications', 'downloadNotify', ['downloads', 'notify', 'alerts']);
	toggle('search-suggestions', 'searchSuggestions', ['search', 'autocomplete', 'privacy']);
	toggle('rounded-corners', 'roundedCorners', ['appearance', 'radius', 'shape']);
	toggle('animations', 'motion', ['motion', 'reduce motion', 'appearance']);
	toggle('shortcuts', 'tiles', ['start page', 'new tab', 'tiles']);
	toggle('clock', 'clock', ['start page', 'new tab', 'time']);
	items.push(
		settingItem(
			'compact-tabs',
			tabPreferenceLabels.compactTabs,
			['setting', 'settings', 'toggle', 'tabs', 'small', 'density'],
			() => {
				const on = compactTabsEnabled();
				return { value: on, label: on ? 'On' : 'Off' };
			},
			(next) => setTabPreference(compactTabsKey, next),
			options,
		),
	);
	items.push(
		settingItem(
			'double-click-close-tab',
			tabPreferenceLabels.doubleClickCloseTab,
			['setting', 'settings', 'toggle', 'tabs', 'close', 'mouse'],
			() => {
				const on = doubleClickCloseTabEnabled();
				return { value: on, label: on ? 'On' : 'Off' };
			},
			(next) => setTabPreference(doubleClickCloseTabKey, next),
			options,
		),
	);
	items.push(
		settingItem(
			'tab-layout',
			choicePreferences.layout.label,
			['setting', 'settings', 'vertical tabs', 'horizontal tabs', 'sidebar', 'layout'],
			() => {
				const vertical = storage.layout === 'Vertical';
				return { value: vertical, label: vertical ? 'Vertical' : 'Horizontal' };
			},
			(next) => {
				storage.layout = next ? 'Vertical' : 'Horizontal';
			},
			options,
		),
	);
	items.push(
		settingItem(
			'new-tab-position',
			choicePreferences.newtab.label,
			['setting', 'settings', 'new tab', 'position', 'after current', 'end'],
			() => {
				const after = storage.newtab === 'After current';
				return { value: after, label: after ? 'After current tab' : 'At end' };
			},
			(next) => {
				storage.newtab = next ? 'After current' : 'At end';
			},
			options,
		),
	);
	items.push({
		id: 'setting:search-engine',
		type: 'setting',
		title: choicePreferences.engine.label,
		subtitle: `Current: ${storage.engine || 'Bing'}`,
		keywords: [
			'setting',
			'settings',
			'search',
			'engine',
			'provider',
			...engines,
			storage.engine || 'Bing',
		],
		icon: 'search',
		run: () => openFilteredPage(options, 'settings', choicePreferences.engine.label),
	});
	items.push({
		id: 'setting:theme',
		type: 'setting',
		title: 'Theme',
		subtitle: `Current: ${wallpaperTheme()}`,
		keywords: [
			'setting',
			'settings',
			'appearance',
			'wallpaper',
			'background',
			'color',
			'mode',
			'light',
			'dark',
			'system',
			'customize',
			...availableThemeNames(),
		],
		icon: 'paintbrush',
		run: () => options.openInternal('customize'),
	});
	return items;
}

export function themePaletteItems(options: PaletteOptions): PaletteItem[] {
	const current = wallpaperTheme();
	const items: PaletteItem[] = availableThemeNames().map((name) => ({
		id: `theme:${name}`,
		type: 'action',
		title: `Theme: ${name}`,
		subtitle: name === current ? 'Current theme' : 'Change theme',
		keywords: ['theme', 'appearance', 'wallpaper', 'color', name],
		icon: 'paintbrush',
		run: () => {
			storage.theme = name;
			options.changed();
			options.notice?.(`Theme: ${name}`);
		},
	}));
	const currentMode = readThemeMode();
	for (const mode of themeModes) {
		const label = themeModeLabels[mode];
		items.push({
			id: `theme-mode:${mode}`,
			type: 'action',
			title: `Mode: ${label}`,
			subtitle: mode === currentMode ? 'Current mode' : 'Change mode',
			keywords: ['theme', 'mode', 'appearance', 'light', 'dark', 'system', label],
			icon: 'paintbrush',
			run: () => {
				saveThemeMode(mode);
				options.changed();
				options.notice?.(`Mode: ${label}`);
			},
		});
	}
	return items;
}
