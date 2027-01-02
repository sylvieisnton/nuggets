import { controllerPath } from '@mercuryworkshop/scramjet-controller/path';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { resolve } from 'node:path';
import { merp } from '@sylvieisnton/merp/vite';
import solid from '@solidjs/vite-plugin';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { clientPaths } from './server/client-paths.ts';
import { gatePlugin } from './server/gate-plugin.ts';
import { htmlDownload } from './server/html-download.ts';
import { nuggetsMerpOptions } from './server/obfuscation-options.ts';
import { aliasedAssets, obfuscatedName, vendorRuntime } from './server/obfuscation.ts';
import { proxyWorker } from './server/proxy-worker.ts';
import { loopback } from './server/origin.ts';
import { rinDirectory, rinOptions, rinPlugins } from './server/rin.ts';
import { routeMap } from './server/route-map.ts';
import { staticBuild } from './server/static-build.ts';

const defaultRelayUrl = 'https://nugget.ing/';

const securityHeaders = {
	'Content-Security-Policy': "frame-ancestors 'self'",
} as const;

const sharedServerOptions = {
	strictPort: true,
	headers: securityHeaders,
	allowedHosts: true as const,
};

const serverOptions = {
	host: process.env.NUGGETS_HOST || '0.0.0.0',
	...sharedServerOptions,
};

const previewOptions = {
	host: process.env.NUGGETS_HOST || loopback,
	...sharedServerOptions,
};

const { NUGGETS_SCRAMJET_DIR: scramjetCheckout } = loadEnv('', process.cwd(), 'NUGGETS_');
const scramjetDist = scramjetCheckout
	? resolve(scramjetCheckout, 'packages/core/dist')
	: scramjetPath;
const controllerDist = scramjetCheckout
	? resolve(scramjetCheckout, 'packages/controller/dist')
	: controllerPath;

function isStatic(mode: string): boolean {
	return mode === 'static-single' || mode === 'static-sw';
}

function normalBuild(plugin: Plugin): Plugin {
	const { apply } = plugin;
	return {
		...plugin,
		apply: (config, env) =>
			!isStatic(env.mode) &&
			(typeof apply === 'function' ? apply(config, env) : !apply || apply === env.command),
	};
}

function modeOptions(mode: string) {
	const single = mode === 'static-single';
	const compact = isStatic(mode);
	const env = loadEnv(mode, process.cwd(), 'NUGGETS_');
	const relayUrl = compact ? env.NUGGETS_RELAY_URL || defaultRelayUrl : '';
	if (relayUrl) {
		const url = new URL(relayUrl);
		if (
			!['https:', 'wss:', 'http:', 'ws:'].includes(url.protocol) ||
			!url.pathname.endsWith('/') ||
			url.search ||
			url.hash ||
			url.username ||
			url.password
		) {
			throw new Error('NUGGETS_RELAY_URL must be an HTTP or WebSocket URL ending in /.');
		}
	}
	return {
		define: {
			__NUGGETS_SINGLE__: JSON.stringify(single),
			__NUGGETS_STATIC__: JSON.stringify(compact),
			__NUGGETS_RELAY_URL__: JSON.stringify(relayUrl),
		},
		build: compact
			? {
					outDir: single ? 'dist-single' : 'dist-static',
					copyPublicDir: false,
					assetsInlineLimit: Infinity,
					modulePreload: false,
					rolldownOptions: { output: { codeSplitting: false } },
				}
			: undefined,
	};
}

const obfuscatedAssets = routeMap.assetPrefix.replace(/^\//, '').replace(/\/$/, '');

export default defineConfig(({ command, isPreview, mode }) => {
	const runtime = vendorRuntime({ scramjetDist, controllerDist });
	const nameMap = mode === 'static-single' ? undefined : runtime.nameMap;
	const buildMode = modeOptions(mode);
	const relayUrl = JSON.parse(buildMode.define.__NUGGETS_RELAY_URL__) as string;
	return {
		worker: {
			plugins: () => [clientPaths(), merp(nuggetsMerpOptions(relayUrl, { nameMap }))],
			rolldownOptions: {
				output: {
					entryFileNames: (chunk) =>
						`${obfuscatedAssets}/${obfuscatedName(`chunk:${chunk.name}`)}-[hash].js`,
					chunkFileNames: (chunk) =>
						`${obfuscatedAssets}/${obfuscatedName(`chunk:${chunk.name}`)}-[hash].js`,
					assetFileNames: (asset) =>
						`${obfuscatedAssets}/${obfuscatedName(`asset:${asset.name ?? 'asset'}`)}-[hash][extname]`,
				},
			},
		},
		plugins: [
			{ name: 'nuggets-build-mode', config: () => buildMode },
			normalBuild(gatePlugin()),
			clientPaths(),
			merp(nuggetsMerpOptions(relayUrl, { nameMap })),
			solid(),
			aliasedAssets(runtime),
			staticBuild({ single: false, runtime }),
			staticBuild({ single: true, runtime }),
			htmlDownload(),
			normalBuild(proxyWorker(nameMap)),
			command === 'serve' &&
				!isStatic(mode) &&
				rinPlugins(rinOptions(rinDirectory(isPreview ? 'preview' : 'dev'))),
		],
		build: {
			copyPublicDir: false,
			minify: 'esbuild',
		},
		server: serverOptions,
		preview: previewOptions,
	};
});
