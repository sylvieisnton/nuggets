export interface RouteMap {
	readonly proxyPrefix: string;
	readonly assetPrefix: string;
	readonly relay: string;
	readonly relayConfig: string;
	readonly scramjetRewrites: string;
	readonly controllerPrefix: string;
	readonly files: Readonly<Record<string, string>>;
}

export const claimMessage = 'claim';

export const fallbackRoutes: RouteMap = {
	proxyPrefix: '/~/sj/',
	assetPrefix: '/assets/',
	relay: '/api/live/',
	relayConfig: '/api/live/config',
	scramjetRewrites: '/$scramjet$rewrites/',
	controllerPrefix: '/$controller$/',
	files: {},
};

export function routes(): RouteMap {
	return typeof __NUGGETS_ROUTES__ === 'undefined' ? fallbackRoutes : __NUGGETS_ROUTES__;
}

export function routePath(path: string): string {
	const files = routes().files;
	return Object.hasOwn(files, path) ? (files[path] ?? path) : path;
}

export function proxyTargetPattern(): RegExp {
	const prefix = routes().proxyPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`^${prefix}[^/]+/[^/]+/(.+)$`);
}
