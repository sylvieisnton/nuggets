import { controllerPath } from '@mercuryworkshop/scramjet-controller/path';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { resolve } from 'node:path';
import solid from '@solidjs/vite-plugin';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { gatePlugin } from './server/gate-plugin.ts';
import { merpObfuscationPlugin, obfuscateCode, obfuscatedName } from './server/obfuscation.ts';
import { proxyWorker } from './server/proxy-worker.ts';
import { loopback, sharedHost } from './server/origin.ts';
import { routeMap } from './server/route-map.ts';
import { staticBuild } from './server/static-build.ts';

const defaultRelayUrl = 'https://rin.sylvieon.dev/';

const securityHeaders = {
	'Content-Security-Policy': "frame-ancestors 'self'",
} as const;

const serverOptions = {
	host: process.env.NUGGETS_HOST || loopback,
	strictPort: true,
	headers: securityHeaders,
	allowedHosts: sharedHost ? [new URL(`https://${sharedHost}`).hostname] : [],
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

const workerObfuscation: Plugin = {
	name: 'nuggets-merp-worker',
	apply: 'build',
	enforce: 'post',
	generateBundle: {
		order: 'pre',
		handler(_options, bundle) {
			for (const output of Object.values(bundle)) {
				if (output.type === 'chunk') {
					output.code = obfuscateCode(output.code, output.fileName);
				}
			}
		},
	},
};

export default defineConfig({
	define: {
		__NUGGETS_ROUTES__: JSON.stringify(routeMap),
	},
	worker: {
		plugins: () => [workerObfuscation],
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
		{ name: 'nuggets-build-mode', config: (_config, { mode }) => modeOptions(mode) },
		normalBuild(gatePlugin()),
		solid(),
		staticBuild({ single: false, scramjetDist, controllerDist }),
		staticBuild({ single: true, scramjetDist, controllerDist }),
		normalBuild(proxyWorker()),
		merpObfuscationPlugin({ scramjetDist, controllerDist }),
	],
	build: {
		copyPublicDir: false,
		minify: 'esbuild',
	},
	server: serverOptions,
	preview: serverOptions,
});
