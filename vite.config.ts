import { controllerPath } from '@mercuryworkshop/scramjet-controller/path';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { resolve } from 'node:path';
import solid from '@solidjs/vite-plugin';
import { defineConfig, loadEnv, normalizePath } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { gatePlugin } from './server/gate-plugin.ts';
import { proxyWorker } from './server/proxy-worker.ts';
import { loopback, sharedHost } from './server/origin.ts';

const flatCopy = { stripBase: true } as const;

const securityHeaders = {
	'Content-Security-Policy': "frame-ancestors 'self'",
} as const;

const serverOptions = {
	host: loopback,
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

export default defineConfig({
	plugins: [
		gatePlugin(),
		solid(),
		proxyWorker(),
		viteStaticCopy({
			targets: [
				...['scramjet.js', 'scramjet.wasm'].map((file) => ({
					src: normalizePath(`${scramjetDist}/${file}`),
					dest: 'scramjet',
					rename: flatCopy,
				})),
				...['controller.api.js', 'controller.inject.js', 'controller.sw.js'].map(
					(file) => ({
						src: normalizePath(`${controllerDist}/${file}`),
						dest: 'controller',
						rename: flatCopy,
					}),
				),
			],
		}),
	],
	server: serverOptions,
	preview: serverOptions,
});
