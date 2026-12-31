import { routePath, routes } from '../../shared/routes.ts';

export const PROXY_PREFIX = routes().proxyPrefix;
export const HTML_REWRITTEN_HEADER = 'x-scramjet-html-rewritten';

export const SHELL_CACHE_PREFIX = 'nuggets-shell-';
export const SHELL_CACHE = `${SHELL_CACHE_PREFIX}${__SHELL_VERSION__}`;
export const ASSET_PREFIX = routes().assetPrefix;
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
	...(__PROXY_SCRIPTS__
		? []
		: [
				routePath('/manifest.webmanifest'),
				routePath('/nuggets.png'),
				routePath('/nuggets.svg'),
				routePath('/icon-192.png'),
			]),
];
const DEV_EXCLUDED_PREFIXES: readonly string[] = __DEV__
	? ['/@vite/', '/@fs/', '/@id/', '/@react-refresh', '/node_modules/', '/src/']
	: [];
export const SHELL_EXCLUDED_PREFIXES: readonly string[] = [
	routes().relay,
	PROXY_PREFIX,
	routes().assetPrefix,
	routePath('/proxy-sw.js'),
	...DEV_EXCLUDED_PREFIXES,
];
