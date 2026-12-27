import type { Library } from '../library-model';
import type { TogglePreferenceKey } from '../../shared/preferences';

export const openSettings = new Set<Library>();

export const librarySettings: Record<
	Library,
	{ title: string; description: string; key: TogglePreferenceKey }
> = {
	bookmarks: {
		title: 'Bookmarks bar',
		description: 'Show the bookmarks bar below the toolbar.',
		key: 'bar',
	},
	history: {
		title: 'History',
		description: 'Record the pages you visit in History.',
		key: 'record',
	},
	downloads: {
		title: 'Downloads',
		description: 'Show a notification when a download is saved.',
		key: 'downloadNotify',
	},
};

export const settingsTitles: Record<Library, string> = {
	bookmarks: 'Bookmarks settings',
	history: 'History settings',
	downloads: 'Downloads settings',
};

export const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
