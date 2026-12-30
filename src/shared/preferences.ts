import { storage } from './storage';

export const togglePreferences = {
	bar: { label: 'Show bookmarks bar', defaultOn: false },
	record: { label: 'Save browsing history', defaultOn: true },
	downloadNotify: { label: 'Download notifications', defaultOn: true },
	searchSuggestions: { label: 'Search suggestions', defaultOn: true },
	roundedCorners: { label: 'Rounded corners', defaultOn: true },
	motion: { label: 'Animations and transitions', defaultOn: true },
	tiles: { label: 'Show shortcuts', defaultOn: true },
	clock: { label: 'Show clock', defaultOn: true },
} as const;

export type TogglePreferenceKey = keyof typeof togglePreferences;

export const tabPreferenceLabels = {
	compactTabs: 'Extra compact tabs',
	doubleClickCloseTab: 'Double-click to close tabs',
} as const;

export const choicePreferences = {
	engine: { label: 'Search engine' },
	layout: { label: 'Tab layout', choices: ['Horizontal', 'Vertical'] },
	newtab: { label: 'New tab position', choices: ['At end', 'After current'] },
} as const;

export function preferenceEnabled(key: TogglePreferenceKey): boolean {
	return togglePreferences[key].defaultOn ? storage[key] !== 'off' : storage[key] === 'on';
}

export function setPreference(key: TogglePreferenceKey, enabled: boolean): void {
	storage[key] = enabled ? 'on' : 'off';
}
