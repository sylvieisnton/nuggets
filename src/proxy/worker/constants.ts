import { productionEngineNamespace } from '../../shared/engine.ts';
import {
	appIcon,
	assetPrefix,
	logo,
	manifest,
	proxyPrefix,
	relay,
	vectorLogo,
	workerPath,
} from '../../shared/paths.ts';

export const PROXY_PREFIX = proxyPrefix;
export const HTML_REWRITTEN_HEADER = __DEV__
	? 'x-scramjet-html-rewritten'
	: `x-${productionEngineNamespace}-html-rewritten`;

export const SHELL_CACHE_PREFIX = 'nuggets-shell-';
export const SHELL_CACHE = `${SHELL_CACHE_PREFIX}${__SHELL_VERSION__}`;
export const ASSET_PREFIX = assetPrefix;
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
	...(__PROXY_SCRIPTS__ ? [] : [manifest, logo, vectorLogo, appIcon]),
];
const DEV_EXCLUDED_PREFIXES: readonly string[] = __DEV__
	? ['/@vite/', '/@fs/', '/@id/', '/@react-refresh', '/node_modules/', '/src/']
	: [];
export const SHELL_EXCLUDED_PREFIXES: readonly string[] = [
	relay,
	PROXY_PREFIX,
	ASSET_PREFIX,
	workerPath,
	...DEV_EXCLUDED_PREFIXES,
];
