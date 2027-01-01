import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import { obfuscateChunks } from './merp.ts';
import { runtimeFiles } from './obfuscation.ts';
import { buildProxyWorker, readPublicFiles, shellVersion } from './proxy-worker.ts';
import { obfuscationSeed, routeFile, routePath } from './route-map.ts';

const assetModule = fileURLToPath(new URL('../src/shared/static-assets.ts', import.meta.url));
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
		plugins: [obfuscateChunks(obfuscationSeed)],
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
	return source.replace(/(?<=["'(])\/[\w./-]+\.(?:avif|jpeg|png|svg|webmanifest)\b/g, (path) => {
		return assets[path] ?? path;
	});
}

function escapedStringLiteral(value: string): string {
	let output = '"';
	for (let index = 0; index < value.length; index++) {
		const code = value.charCodeAt(index);
		output +=
			code < 256
				? `\\x${code.toString(16).padStart(2, '0')}`
				: `\\u${code.toString(16).padStart(4, '0')}`;
	}
	return `${output}"`;
}

export function staticBuild({
	single,
	scramjetDist,
	controllerDist,
}: {
	single: boolean;
	scramjetDist: string;
	controllerDist: string;
}): Plugin {
	let publicDir = '';
	let assets:
		| Promise<{
				readonly publicAssets: Readonly<Record<string, string>>;
				readonly module: string;
				readonly replacements: ReadonlyMap<string, string>;
		  }>
		| undefined;
	const staticAssets = () =>
		(assets ??= readPublicFiles(publicDir).then((files) => {
			const publicAssets: Record<string, string> = {};
			const replacements = new Map<string, string>();
			const declarations: string[] = [];
			const entries: string[] = [];
			let index = 0;
			for (const [file, source] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
				const type = mimeTypes[file.split('.').at(-1) ?? ''];
				if (!type) continue;
				const data = dataUrl(type, source);
				const original = `/${file}`;
				const alias = routePath(original);
				const variable = `asset${index}`;
				const token = `__NUGGETS_STATIC_ASSET_${index}__`;
				declarations.push(`const ${variable} = ${JSON.stringify(token)};`);
				replacements.set(token, data);
				entries.push(`${JSON.stringify(original)}: ${variable}`);
				if (alias !== original) entries.push(`${JSON.stringify(alias)}: ${variable}`);
				publicAssets[original] = data;
				publicAssets[alias] = data;
				index++;
			}
			return {
				publicAssets,
				module: `${declarations.join('')}export const assets = {${entries.join(',')}};`,
				replacements,
			};
		}));
	return {
		name: 'nuggets-static-build',
		enforce: 'post',
		apply: (_config, { mode }) => mode === (single ? 'static-single' : 'static-sw'),
		configResolved(config) {
			publicDir = config.publicDir;
		},
		async load(id) {
			if (id === catalogWorker) {
				return `import InlineCatalogWorker from './worker?worker&inline';
export function startCatalogWorker() { return new InlineCatalogWorker(); }`;
			}
			if (id === assetModule) {
				return (await staticAssets()).module;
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
				const { publicAssets: publicFiles, replacements } = await staticAssets();
				const vendor = single
					? undefined
					: await runtimeFiles({ scramjetDist, controllerDist });
				const api = vendor?.get('/controller/controller.api.js') ?? '';
				const wasm = vendor?.get('/scramjet/scramjet.wasm') ?? '';
				const allReplacements = new Map(replacements);
				allReplacements.set(
					'__NUGGETS_STATIC_CONTROLLER_API__',
					single ? '' : dataUrl('text/javascript', api),
				);
				allReplacements.set(
					'__NUGGETS_STATIC_WASM__',
					single ? '' : dataUrl('application/wasm', wasm),
				);
				if (single) {
					allReplacements.set('__NUGGETS_FRAME_RUNTIME__', await buildFrameRuntime());
				}
				for (const output of Object.values(bundle)) {
					if (output.type !== 'chunk') continue;
					let code = output.code;
					for (const [token, value] of allReplacements) {
						const literal = JSON.stringify(value);
						code = code.replaceAll(escapedStringLiteral(token), () => literal);
					}
					output.code = code;
				}
				let html = replaceAssets(
					page.source.toString().replace(/\s*<link rel="manifest"[^>]*>/, ''),
					publicFiles,
				);
				for (const [file, output] of Object.entries(bundle)) {
					if (file === 'index.html') continue;
					const url = `/${file}`;
					if (
						output.type === 'chunk' &&
						output.isEntry &&
						html.includes(`src="${url}"`)
					) {
						const source = output.code.replace(/<\/script/gi, '<\\/script');
						const tag = `<script type="module">${source}</script>`;
						html = html.replace(
							new RegExp(`<script\\b[^>]*src="${url}"[^>]*></script>`),
							() => tag,
						);
					} else if (
						output.type === 'asset' &&
						file.endsWith('.css') &&
						html.includes(`href="${url}"`)
					) {
						const source = replaceAssets(output.source.toString(), publicFiles);
						html = html.replace(
							new RegExp(`<link\\b[^>]*href="${url}"[^>]*>`),
							() => `<style>${source.replace(/<\/style/gi, '<\\/style')}</style>`,
						);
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
					assets: [],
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
