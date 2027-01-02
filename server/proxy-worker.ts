import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { merp } from '@sylvieisnton/merp/vite';
import { build, type Plugin } from 'vite';
import { clientPaths } from './client-paths.ts';
import type { VendorRuntime } from './obfuscation.ts';
import { nuggetsMerpOptions } from './obfuscation-options.ts';
import { routeFile, routeMap, routePath } from './route-map.ts';

const WORKER_FILE = 'proxy-sw.js';
const entry = fileURLToPath(new URL('../src/proxy/worker/index.ts', import.meta.url));

export interface ProxyWorkerOptions {
	readonly dev: boolean;
	readonly assets: readonly string[];
	readonly version: string;
	readonly scripts?: Readonly<Record<string, string>>;
	readonly nameMap?: VendorRuntime['nameMap'];
}

export async function buildProxyWorker(options: ProxyWorkerOptions): Promise<string> {
	const result = await build({
		configFile: false,
		envDir: false,
		publicDir: false,
		logLevel: 'warn',
		plugins: [
			clientPaths(),
			merp(
				nuggetsMerpOptions('', {
					nameMap: options.nameMap,
					preservePublicNames: options.dev,
					...(options.dev
						? {
								blockedWords: [],
								blockedProperties: [],
								excludedNames: [],
								encodedIdentifiers: {},
								hideProxy: false,
								stripConsole: false,
								renameClasses: false,
								scrambleCssContent: false,
								domNames: undefined,
								cssReplacements: [],
								virtualModules: {},
							}
						: {}),
				}),
			),
		],
		define: {
			__DEV__: JSON.stringify(options.dev),
			__SHELL_ASSETS__: JSON.stringify(options.assets),
			__SHELL_VERSION__: JSON.stringify(options.version),
			__PROXY_SCRIPTS__: JSON.stringify(options.scripts ?? null),
		},
		build: {
			write: false,
			minify: false,
			modulePreload: false,
			rolldownOptions: {
				input: entry,
				output: { format: 'es', entryFileNames: WORKER_FILE },
			},
		},
	});
	const [bundle] = Array.isArray(result) ? result : [result];
	if (!bundle || !('output' in bundle) || bundle.output.length !== 1) {
		throw new Error('The proxy service worker must build into a single file.');
	}
	return bundle.output[0].code;
}

export function shellVersion(files: ReadonlyMap<string, string | Uint8Array>): string {
	const hash = createHash('sha256');
	for (const name of [...files.keys()].sort()) {
		const content = files.get(name) ?? '';
		hash.update(`${name}\0${Buffer.byteLength(content)}\0`).update(content);
	}
	return hash.digest('hex').slice(0, 12);
}

export async function readPublicFiles(directory: string): Promise<Map<string, Uint8Array>> {
	const files = new Map<string, Uint8Array>();
	if (!directory) return files;
	for (const item of await readdir(directory, { recursive: true, withFileTypes: true })) {
		if (!item.isFile()) continue;
		const path = join(item.parentPath, item.name);
		files.set(relative(directory, path).replaceAll('\\', '/'), await readFile(path));
	}
	return files;
}

export function proxyWorker(nameMap?: VendorRuntime['nameMap']): Plugin {
	let publicDir = '';
	return {
		name: 'nuggets-proxy-worker',
		enforce: 'post',
		configResolved(config) {
			publicDir = config.publicDir;
		},
		configureServer(server) {
			server.middlewares.use((request, response, next) => {
				if (request.url?.split('?')[0] !== routePath(`/${WORKER_FILE}`)) {
					next();
					return;
				}
				buildProxyWorker({ dev: true, assets: [], version: 'dev' }).then((code) => {
					for (const [name, value] of Object.entries(
						server.config.server.headers ?? {},
					)) {
						if (value !== undefined) response.setHeader(name, value);
					}
					response.setHeader('Content-Type', 'text/javascript');
					response.setHeader('Cache-Control', 'no-cache');
					response.end(code);
				}, next);
			});
		},
		generateBundle: {
			order: 'post',
			async handler(_options, bundle) {
				const files = new Map<string, string | Uint8Array>(
					await readPublicFiles(publicDir),
				);
				for (const [name, output] of Object.entries(bundle)) {
					files.set(name, output.type === 'chunk' ? output.code : output.source);
				}
				const assetPrefix = routeMap.assetPrefix.replace(/^\//, '');
				const assets = Object.keys(bundle)
					.filter((file) => file.startsWith(assetPrefix))
					.map((file) => `/${file}`)
					.sort();
				const source = await buildProxyWorker({
					dev: false,
					nameMap,
					assets,
					version: shellVersion(files),
				});
				this.emitFile({
					type: 'asset',
					fileName: routeFile(`/${WORKER_FILE}`),
					source,
				});
			},
		},
	};
}
