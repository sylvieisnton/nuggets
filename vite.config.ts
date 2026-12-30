import { controllerPath } from '@mercuryworkshop/scramjet-controller/path';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import solid from '@solidjs/vite-plugin';
import { defineConfig, normalizePath } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { gatePlugin } from './server/gate-plugin.ts';
import { proxyWorker } from './server/proxy-worker.ts';
import { loopback, sharedHost } from './server/wisp.ts';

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

export default defineConfig({
	plugins: [
		gatePlugin(),
		solid(),
		proxyWorker(),
		viteStaticCopy({
			targets: [
				...['scramjet.js', 'scramjet.wasm'].map((file) => ({
					src: normalizePath(`${scramjetPath}/${file}`),
					dest: 'scramjet',
					rename: flatCopy,
				})),
				...['controller.api.js', 'controller.inject.js', 'controller.sw.js'].map(
					(file) => ({
						src: normalizePath(`${controllerPath}/${file}`),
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
