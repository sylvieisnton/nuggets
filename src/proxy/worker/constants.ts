export const PROXY_PREFIX = '/~/sj/';
export const HTML_REWRITTEN_HEADER = 'x-scramjet-html-rewritten';

export const SHELL_CACHE_PREFIX = 'nuggets-shell-';
export const SHELL_CACHE = `${SHELL_CACHE_PREFIX}${__SHELL_VERSION__}`;
export const ASSET_PREFIX = '/assets/';
export const SANDBOX_CSP = 'sandbox allow-same-origin';
export const NAVIGATION_DESTINATIONS: ReadonlySet<string> = new Set([
	'document',
	'iframe',
	'frame',
	'object',
	'embed',
]);
export const SANDBOXED_DESTINATIONS: ReadonlySet<string> = new Set([
	...NAVIGATION_DESTINATIONS,
	'fencedframe',
]);
export const SHELL_PRECACHE: readonly string[] = [
	'/',
	'/index.html',
	'/manifest.webmanifest',
	'/nuggets.png',
	'/nuggets.svg',
	'/icon-192.png',
];
const DEV_EXCLUDED_PREFIXES: readonly string[] = __DEV__
	? ['/@vite/', '/@fs/', '/@id/', '/@react-refresh', '/node_modules/', '/src/']
	: [];
export const SHELL_EXCLUDED_PREFIXES: readonly string[] = [
	'/wisp/',
	PROXY_PREFIX,
	'/scramjet/',
	'/controller/',
	'/proxy-sw.js',
	...DEV_EXCLUDED_PREFIXES,
];
