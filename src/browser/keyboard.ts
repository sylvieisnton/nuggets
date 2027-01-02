const selectTabActions = [
	'select-tab-1',
	'select-tab-2',
	'select-tab-3',
	'select-tab-4',
	'select-tab-5',
	'select-tab-6',
	'select-tab-7',
	'select-tab-8',
	'select-tab-9',
] as const;

type SelectTabAction = (typeof selectTabActions)[number];

export type ShortcutAction =
	| 'new-tab'
	| 'new-private-tab'
	| 'close-tab'
	| 'reopen-tab'
	| 'next-tab'
	| 'previous-tab'
	| 'split-view'
	| SelectTabAction
	| 'focus-address'
	| 'reload-tab'
	| 'bookmark-page'
	| 'history'
	| 'toggle-bookmarks-bar'
	| 'bookmarks'
	| 'tab-search'
	| 'palette'
	| 'find'
	| 'zoom-in'
	| 'zoom-out'
	| 'zoom-reset';

export type ShortcutEvent = Pick<
	KeyboardEvent,
	'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
> & {
	code?: string;
};

type ShortcutItem = {
	keys: readonly string[];
	label: string;
	action?: ShortcutAction;
};

type ShortcutGroup = {
	title: string;
	items: readonly ShortcutItem[];
};

export const shortcutGroups: readonly ShortcutGroup[] = [
	{
		title: 'Tabs',
		items: [
			{ action: 'new-tab', keys: ['Alt', 'N'], label: 'New tab' },
			{ action: 'new-private-tab', keys: ['Alt', 'Shift', 'N'], label: 'New private tab' },
			{ action: 'close-tab', keys: ['Alt', 'W'], label: 'Close current tab' },
			{ action: 'reopen-tab', keys: ['Alt', 'R'], label: 'Reopen closed tab' },
			{ action: 'next-tab', keys: ['Alt', 'PageDown'], label: 'Next tab' },
			{ action: 'previous-tab', keys: ['Alt', 'PageUp'], label: 'Previous tab' },
			{ action: 'split-view', keys: ['Alt', 'S'], label: 'Open or exit split view' },
			{
				action: 'select-tab-1',
				keys: ['Ctrl', '1-9'],
				label: 'Switch to tab 1-9 (9 selects the last tab)',
			},
		],
	},
	{
		title: 'Navigation',
		items: [
			{ action: 'focus-address', keys: ['Ctrl', 'L'], label: 'Focus address bar' },
			{ action: 'reload-tab', keys: ['Ctrl', 'R'], label: 'Reload current tab' },
			{ action: 'bookmark-page', keys: ['Ctrl', 'D'], label: 'Bookmark current page' },
			{ action: 'history', keys: ['Ctrl', 'H'], label: 'Open history' },
			{ action: 'bookmarks', keys: ['Ctrl', 'Shift', 'O'], label: 'Open bookmarks' },
			{
				action: 'toggle-bookmarks-bar',
				keys: ['Ctrl', 'Shift', 'B'],
				label: 'Show or hide bookmarks bar',
			},
			{ action: 'tab-search', keys: ['Ctrl', 'Shift', 'A'], label: 'Search open tabs' },
			{ action: 'palette', keys: ['Ctrl', 'K'], label: 'Open command palette' },
		],
	},
	{
		title: 'Page',
		items: [
			{ action: 'find', keys: ['Ctrl', 'F'], label: 'Find in page' },
			{ action: 'zoom-in', keys: ['Ctrl', '+'], label: 'Zoom in' },
			{ action: 'zoom-out', keys: ['Ctrl', '-'], label: 'Zoom out' },
			{ action: 'zoom-reset', keys: ['Ctrl', '0'], label: 'Reset zoom' },
		],
	},
];

function selectTabAction(key: string): SelectTabAction | undefined {
	return /^[1-9]$/.test(key) ? selectTabActions[Number(key) - 1] : undefined;
}

export function isMacPlatform(
	platform: string = typeof navigator !== 'undefined'
		? `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`
		: '',
): boolean {
	return /mac|iphone|ipad|ipod/i.test(platform);
}

const nonTextInputTypes = new Set<string>([
	'button',
	'checkbox',
	'color',
	'file',
	'hidden',
	'image',
	'radio',
	'range',
	'reset',
	'submit',
]);

export function isEditableTarget(target: EventTarget | null): boolean {
	if (target === null) return false;
	const element = target as {
		tagName?: unknown;
		type?: unknown;
		isContentEditable?: unknown;
	};
	if (typeof element.tagName !== 'string') return false;
	const tagName = element.tagName.toUpperCase();
	if (tagName === 'TEXTAREA' || tagName === 'SELECT') return true;
	if (tagName === 'INPUT') {
		const type =
			typeof element.type === 'string' && element.type ? element.type.toLowerCase() : 'text';
		return !nonTextInputTypes.has(type);
	}
	return element.isContentEditable === true;
}

function altShortcutKey(event: ShortcutEvent): string {
	const key = event.key.toLowerCase();
	if (/^[a-z0-9]$/.test(key) || key === 'pagedown' || key === 'pageup') return key;
	const code = event.code;
	if (code) {
		const letter = /^Key([A-Z])$/.exec(code);
		if (letter) return letter[1].toLowerCase();
		const digit = /^Digit([0-9])$/.exec(code);
		if (digit) return digit[1];
		if (code === 'PageDown') return 'pagedown';
		if (code === 'PageUp') return 'pageup';
	}
	return key;
}

export function shortcutFor(event: ShortcutEvent, platform?: string): ShortcutAction | undefined {
	if (event.altKey) {
		if (event.ctrlKey || event.metaKey) return undefined;
		if (event.shiftKey) return altShortcutKey(event) === 'n' ? 'new-private-tab' : undefined;
		switch (altShortcutKey(event)) {
			case 'n':
				return 'new-tab';
			case 'w':
				return 'close-tab';
			case 'r':
				return 'reopen-tab';
			case 'pagedown':
				return 'next-tab';
			case 'pageup':
				return 'previous-tab';
			case 's':
				return 'split-view';
			default:
				return undefined;
		}
	}
	const primary = isMacPlatform(platform) ? event.metaKey : event.ctrlKey;
	if (!primary) return undefined;
	const key = event.key.toLowerCase();
	if (event.shiftKey) {
		switch (key) {
			case 'b':
				return 'toggle-bookmarks-bar';
			case 'o':
				return 'bookmarks';
			case 'a':
				return 'tab-search';
			case '=':
			case '+':
				return 'zoom-in';
			case '-':
			case '_':
				return 'zoom-out';
			default:
				return undefined;
		}
	}
	switch (key) {
		case 'k':
			return 'palette';
		case 'l':
			return 'focus-address';
		case 'r':
			return 'reload-tab';
		case 'd':
			return 'bookmark-page';
		case 'h':
			return 'history';
		case 'f':
			return 'find';
		case '=':
		case '+':
			return 'zoom-in';
		case '-':
			return 'zoom-out';
		case '0':
			return 'zoom-reset';
		default:
			return selectTabAction(key);
	}
}

export function shortcutTabNumber(action: ShortcutAction): number | undefined {
	const index = (selectTabActions as readonly ShortcutAction[]).indexOf(action);
	return index === -1 ? undefined : index + 1;
}

export function formatShortcutKeys(keys: readonly string[], platform?: string): string[] {
	const mac = isMacPlatform(platform);
	return keys.map((key) => {
		if (!mac) return key;
		if (key === 'Ctrl') return 'Cmd';
		if (key === 'Alt') return 'Option';
		return key;
	});
}
