import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { merp } from '@sylvieisnton/merp/vite';
import { build, type Plugin } from 'vite';
import { clientPaths } from './client-paths.ts';
import { obfuscatedName, type VendorRuntime } from './obfuscation.ts';
import { nuggetsMerpOptions } from './obfuscation-options.ts';
import { buildProxyWorker, readPublicFiles, shellVersion } from './proxy-worker.ts';
import { routeFile, routePath } from './route-map.ts';

const runtimeModule = fileURLToPath(
	new URL('../src/proxy/index/static-runtime.ts', import.meta.url),
);
const catalogWorker = fileURLToPath(new URL('../src/games/catalog-worker.ts', import.meta.url));
const frameRuntimeModule = fileURLToPath(
	new URL('../src/proxy/single/runtime-source.ts', import.meta.url),
);
const frameRuntimeEntry = fileURLToPath(
	new URL('../src/proxy/single/runtime/index.ts', import.meta.url),
);
const largeString = /"(?:data:[\w/+.-]+;base64,)?[A-Za-z0-9+/=_-]{200000,}"/g;
const mimeTypes: Readonly<Record<string, string>> = {
	avif: 'image/avif',
	jpeg: 'image/jpeg',
	png: 'image/png',
	svg: 'image/svg+xml',
};

function dataUrl(type: string, source: string | Uint8Array): string {
	return `data:${type};base64,${Buffer.from(source).toString('base64')}`;
}

async function buildFrameRuntime(): Promise<string> {
	const result = await build({
		configFile: false,
		envDir: false,
		publicDir: false,
		logLevel: 'warn',
		plugins: [clientPaths(), merp(nuggetsMerpOptions())],
		build: {
			write: false,
			minify: true,
			modulePreload: false,
			rolldownOptions: {
				input: frameRuntimeEntry,
				output: { format: 'iife', entryFileNames: 'frame-runtime.js' },
			},
		},
	});
	const [bundle] = Array.isArray(result) ? result : [result];
	if (!bundle || !('output' in bundle) || bundle.output.length !== 1) {
		throw new Error('The frame runtime must build into a single file.');
	}
	return bundle.output[0].code;
}

function replaceAssets(source: string, assets: Readonly<Record<string, string>>): string {
	return source.replace(/(?<=["'`(])\/[\w./-]+\.(?:avif|jpeg|png|svg|webmanifest)\b/g, (path) => {
		return assets[path] ?? path;
	});
}

function extractLargeStrings(source: string): { code: string; data: string[] } {
	const global = `globalThis.${obfuscatedName('static:data-global')}`;
	const data: string[] = [];
	const code = source.replace(largeString, (literal) => {
		const index = data.length;
		data.push(`(${global}||=[])[${index}]=${literal};`);
		return `${global}[${index}]`;
	});
	return { code, data };
}

export function staticBuild({
	single,
	runtime,
}: {
	single: boolean;
	runtime: VendorRuntime;
}): Plugin {
	let publicDir = '';
	return {
		name: 'nuggets-static-build',
		enforce: 'post',
		apply: (_config, { mode }) => mode === (single ? 'static-single' : 'static-sw'),
		configResolved(config) {
			publicDir = config.publicDir;
		},
		load(id) {
			if (id === catalogWorker) {
				return `import InlineCatalogWorker from './worker?worker&inline';
export function startCatalogWorker() { return new InlineCatalogWorker(); }`;
			}
			if (single && id === frameRuntimeModule) {
				return `export const frameRuntime = ${JSON.stringify('__NUGGETS_FRAME_RUNTIME__')};`;
			}
			if (id !== runtimeModule) return;
			return `export const controllerApi = ${JSON.stringify('__NUGGETS_STATIC_CONTROLLER_API__')};
export const wasmPath = ${JSON.stringify('__NUGGETS_STATIC_WASM__')};`;
		},
		generateBundle: {
			order: 'post',
			async handler(_options, bundle) {
				const page = bundle['index.html'];
				if (page?.type !== 'asset')
					throw new Error('Static build did not emit index.html.');
				const external: string[] = [];
				const emitExternal = (
					key: string,
					extension: string,
					source: string | Uint8Array,
				): string => {
					const hash = createHash('sha256').update(source).digest('hex').slice(0, 8);
					const fileName = `${obfuscatedName(`static:${key}`)}-${hash}.${extension}`;
					this.emitFile({ type: 'asset', fileName, source });
					external.push(`/${fileName}`);
					return `/${fileName}`;
				};
				const vendor = single ? undefined : await runtime.files();
				const publicFiles: Record<string, string> = {};
				const allReplacements = new Map<string, string>();
				for (const [file, source] of await readPublicFiles(publicDir)) {
					const type = mimeTypes[file.split('.').at(-1) ?? ''];
					if (!type) continue;
					const url = dataUrl(type, source);
					publicFiles[`/${file}`] = url;
					publicFiles[routePath(`/${file}`)] = url;
				}
				allReplacements.set(
					'__NUGGETS_STATIC_CONTROLLER_API__',
					single
						? ''
						: emitExternal(
								'controller-api',
								'js',
								vendor?.get('/controller/controller.api.js') ?? '',
							),
				);
				const wasm = vendor?.get('/scramjet/scramjet.wasm') ?? '';
				allReplacements.set(
					'__NUGGETS_STATIC_WASM__',
					single ? '' : dataUrl('application/wasm', wasm),
				);
				if (single) {
					allReplacements.set('__NUGGETS_FRAME_RUNTIME__', await buildFrameRuntime());
				}
				for (const output of Object.values(bundle)) {
					if (output.type !== 'chunk') continue;
					let code = replaceAssets(output.code, publicFiles);
					for (const [token, value] of allReplacements) {
						const literal = JSON.stringify(value);
						code = code.replace(new RegExp(`(["'\`])${token}\\1`, 'g'), () => literal);
					}
					output.code = code;
				}
				let html = replaceAssets(
					page.source.toString().replace(/\s*<link rel="manifest"[^>]*>/, ''),
					publicFiles,
				);
				for (const [file, output] of Object.entries(bundle)) {
					if (file === 'index.html' || external.includes(`/${file}`)) continue;
					const url = `/${file}`;
					if (
						output.type === 'chunk' &&
						output.isEntry &&
						html.includes(`src="${url}"`)
					) {
						if (single) {
							const source = output.code
								.replaceAll('<!--', '<\\x21--')
								.replace(/<\/script/gi, '<\\/script');
							const tag = `<script type="module">${source}</script>`;
							html = html.replace(
								new RegExp(`<script\\b[^>]*src="${url}"[^>]*></script>`),
								() => tag,
							);
						} else {
							const { code, data } = extractLargeStrings(output.code);
							const dataTags = data
								.map((script, index) => {
									const url = emitExternal(`data:${index}`, 'js', script);
									return `<script defer src="${url}"></script>`;
								})
								.join('');
							const target = emitExternal('js', 'js', code);
							html = html.replace(
								new RegExp(`<script\\b[^>]*src="${url}"[^>]*></script>`),
								() => `${dataTags}<script type="module" src="${target}"></script>`,
							);
						}
					} else if (
						output.type === 'asset' &&
						file.endsWith('.css') &&
						html.includes(`href="${url}"`)
					) {
						const source = replaceAssets(output.source.toString(), publicFiles);
						if (single) {
							html = html.replace(
								new RegExp(`<link\\b[^>]*href="${url}"[^>]*>`),
								() => `<style>${source.replace(/<\/style/gi, '<\\/style')}</style>`,
							);
						} else {
							const target = emitExternal('css', 'css', source);
							html = html.replace(`href="${url}"`, () => `href="${target}"`);
						}
					} else {
						throw new Error(`Unexpected external asset in static build: ${file}`);
					}
					delete bundle[file];
				}
				page.source = html;
				if (single) return;
				const sw = String(vendor?.get('/controller/controller.sw.js') ?? '');
				const scramjet = String(vendor?.get('/scramjet/scramjet.js') ?? '');
				const inject = String(vendor?.get('/controller/controller.inject.js') ?? '');
				const scripts = {
					[routePath('/scramjet/scramjet.js')]: scramjet,
					[routePath('/controller/controller.inject.js')]: inject,
				};
				const source = await buildProxyWorker({
					dev: false,
					nameMap: runtime.nameMap,
					assets: external,
					version: shellVersion(new Map(Object.entries({ html, sw, ...scripts }))),
					scripts,
				});
				this.emitFile({
					type: 'asset',
					fileName: routeFile('/proxy-sw.js'),
					source: `${sw.replace(/\n\/\/# sourceMappingURL=.*$/, '')}\n;\n${source}`,
				});
			},
		},
	};
}
