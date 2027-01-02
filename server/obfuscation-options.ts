import { fileURLToPath } from 'node:url';
import {
	obfuscatedName,
	scrambledFont,
	type MerpPluginOptions,
	type ObfuscationOptions,
} from '@sylvieisnton/merp/vite';
import { normalizePath } from 'vite';
import { reservedNames } from './merp.ts';
import { obfuscationSeed } from './route-map.ts';

const secretsModule = normalizePath(
	fileURLToPath(new URL('../src/shared/build-secrets.ts', import.meta.url)),
);

const fontFile = fileURLToPath(
	new URL(
		'../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
		import.meta.url,
	),
);

const elementIds = [
	'adblock',
	'adblock-popup',
	'address',
	'back',
	'bookmark-bar',
	'bookmarks',
	'browser-menu',
	'content',
	'customize',
	'customize-sidebar',
	'customize-sidebar-close',
	'customize-sidebar-content',
	'customize-sidebar-title',
	'engine',
	'find-bar',
	'find-close',
	'find-input',
	'find-next',
	'find-previous',
	'find-status',
	'forward',
	'frames',
	'fullscreen',
	'history',
	'home',
	'internal',
	'navigation',
	'new-tab',
	'nuggets-page-navigation',
	'palette-input',
	'palette-results',
	'private-notice',
	'query',
	'reader-mode',
	'reader-overlay',
	'reload',
	'search',
	'settings',
	'shortcuts',
	'site-settings',
	'site-settings-popup',
	'site-settings-private-note',
	'split-divider',
	'split-empty',
	'star',
	'start',
	'start-dialog-title',
	'tab-menu',
	'tab-panel',
	'tab-rail',
	'tab-resize',
	'tabs',
	'toast',
	'undo-toasts',
];

const idPrefixes = [
	'bb-folder-options-',
	'nuggets-folder-options-',
	'nuggets-page-nav-',
	'palette-group-',
	'palette-option-',
	'suggestions-',
	'theme-gallery-',
];

const popupIds = ['adblock-popup', 'site-settings-popup'];

const shortcutActions = [
	'bookmark-page',
	'bookmarks',
	'close-tab',
	'find',
	'focus-address',
	'history',
	'new-private-tab',
	'new-tab',
	'next-tab',
	'palette',
	'previous-tab',
	'reload-tab',
	'reopen-tab',
	'split-view',
	'tab-search',
	'toggle-bookmarks-bar',
	'zoom-in',
	'zoom-out',
	'zoom-reset',
	...Array.from({ length: 9 }, (_, index) => `select-tab-${index + 1}`),
];

const eventNames = [
	'download',
	'downloadchange',
	'favicon',
	'notice',
	'pagechange',
	'pagetitle',
	'sitedatacleared',
	'splitchange',
	'visit',
];

const eventCallees = ['CustomEvent', 'Event', 'addEventListener', 'publish', 'removeEventListener'];

const idAttributes = ['aria-controls', 'aria-describedby', 'aria-labelledby', 'for', 'id'];
const actionAttributes = ['action', 'data-action'];

const cssReplacements: ReadonlyArray<readonly [string, string]> = [
	['--game-hue', '--ga\\6d e-hue'],
	['--games-max-width', '--ga\\6d es-max-width'],
	['nuggets-pages', 'nu\\67 gets-pages'],
	['container: games-player-stage', 'container: ga\\6d es-player-stage'],
	['container:games-player-stage', 'container:ga\\6d es-player-stage'],
	['@container games-player-stage', '@container ga\\6d es-player-stage'],
	['[data-page=games]', '[data-page=g\\61 mes]'],
	["[data-page='games']", "[data-page='g\\61 mes']"],
	['[data-page="games"]', '[data-page="g\\61 mes"]'],
];

const markers =
	/__nuggetsFrame|__nuggetsWorker|__nFrameNavigate|__nImport|__nConfig|__nState|__nUrl|nuggets-download/g;

function secretsSource(): string {
	const seed = obfuscationSeed;
	const font = scrambledFont(fontFile, seed);
	const values = {
		storageSalt: obfuscatedName(seed, 'storage:salt'),
		scrambleFamily: obfuscatedName(seed, 'font:interface'),
		scrambleMap: font.map,
		scrambleData: font.data,
	};
	return Object.entries(values)
		.map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`)
		.join('\n');
}

export function nuggetsObfuscationOptions(relayUrl = ''): ObfuscationOptions {
	return {
		blockedWords: ['libcurl', 'scramjet', 'proxy', 'wisp', /\brin/i, /games?/i],
		blockedProperties: ['libcurl', 'scramjet', 'proxy', 'wisp', /\brin/i, /\bgames?\b/i],
		excludedNames: ['$scramjetController'],
		encodedIdentifiers: relayUrl ? { __NUGGETS_RELAY_URL__: relayUrl } : {},
		hideProxy: true,
		stripConsole: true,
		renameClasses: true,
		scrambleCssContent: true,
		domNames: {
			ids: elementIds,
			idPrefixes,
			popupIds,
			actions: shortcutActions,
			events: eventNames,
			eventCallees,
			eventFiles: [/\/src\/(?:browser\/keyboard|app\/keyboard-shortcuts)\.ts$/],
			idAttributes,
			actionAttributes,
			markers,
		},
		cssReplacements,
		maxHiddenLength: 4096,
	};
}

export function nuggetsMerpOptions(
	relayUrl = '',
	overrides: MerpPluginOptions = {},
): MerpPluginOptions {
	return {
		seed: obfuscationSeed,
		style: 'word',
		renameFiles: false,
		phase: 'generateBundle',
		preservePublicNames: false,
		reserve: reservedNames,
		sourceFile: /\/src\/(?!test\/).*\.tsx?(?:$|\?)/,
		dependencyFile: /\/node_modules\/.*\.m?js(?:$|\?)/,
		styleFile: /\.s?css(?:$|\?)/,
		virtualModules: { [secretsModule]: secretsSource() },
		...nuggetsObfuscationOptions(relayUrl),
		...overrides,
	};
}
