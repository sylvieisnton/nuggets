import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Indraughts as transformSources } from 'merp-obfuscator';
import type { Plugin } from 'vite';
import { obfuscationSeed, publicFiles, routeFile, routeMap, routePath } from './route-map.ts';

const nameCache = new Map<string, string>();

export function obfuscatedName(key: string): string {
	const cached = nameCache.get(key);
	if (cached) return cached;
	const result = transformSources(
		{ 'name.js': 'const n = 0;' },
		{
			seed: `${obfuscationSeed}:name:${key}`,
			style: 'hex',
			renameFiles: false,
			preservePublicNames: false,
			escapeCharacters: false,
		},
	);
	const name = result.renames[0]?.obfuscated;
	if (!name) throw new Error(`merp did not generate a name for ${key}`);
	nameCache.set(key, name);
	return name;
}

export function obfuscateCode(source: string, name = 'chunk.js'): string {
	const result = transformSources(
		{ [name]: source },
		{
			seed: obfuscationSeed,
			renameFiles: false,
			preservePublicNames: true,
			escapeCharacters: true,
		},
	);
	return result.transformed[0]?.text ?? source;
}

const vendorReplacements: readonly (readonly [string, string])[] = [
	['/$scramjet$rewrites/', routeMap.scramjetRewrites],
	['/$controller$/', routeMap.controllerPrefix],
	['/~/sj/', routeMap.proxyPrefix],
	['/scramjet/scramjet.js', routePath('/scramjet/scramjet.js')],
	['/scramjet/scramjet.wasm', routePath('/scramjet/scramjet.wasm')],
	['/controller/controller.api.js', routePath('/controller/controller.api.js')],
	['/controller/controller.inject.js', routePath('/controller/controller.inject.js')],
	['/controller/controller.sw.js', routePath('/controller/controller.sw.js')],
	['/proxy-sw.js', routePath('/proxy-sw.js')],
];

export function rewriteVendorPaths(source: string): string {
	let output = source;
	for (const [from, to] of vendorReplacements) {
		if (from !== to) output = output.replaceAll(from, to);
	}
	return output;
}

export function obfuscateVendor(source: string, name: string): string {
	return obfuscateCode(rewriteVendorPaths(source), name);
}

const publicReplacements = (): readonly (readonly [string, string])[] => {
	const files = publicFiles();
	return [...files]
		.sort((a, b) => b.length - a.length)
		.map((file) => [file, routePath(file)] as const)
		.filter(([from, to]) => from !== to);
};

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function rewritePublicPaths(text: string): string {
	let output = text;
	for (const [from, to] of publicReplacements()) {
		output = output.replace(new RegExp(`(?<![\\w:.-])${escapeRegExp(from)}`, 'g'), () => to);
	}
	return output;
}

export function isStaticMode(mode: string): boolean {
	return mode === 'static-sw' || mode === 'static-single';
}

export interface VendorDirectories {
	readonly scramjetDist: string;
	readonly controllerDist: string;
}

export async function runtimeFiles(
	directories: VendorDirectories,
): Promise<Map<string, string | Uint8Array>> {
	const [scramjet, wasm, controllerApi, controllerInject, controllerSw] = await Promise.all([
		readFile(join(directories.scramjetDist, 'scramjet.js'), 'utf8'),
		readFile(join(directories.scramjetDist, 'scramjet.wasm')),
		readFile(join(directories.controllerDist, 'controller.api.js'), 'utf8'),
		readFile(join(directories.controllerDist, 'controller.inject.js'), 'utf8'),
		readFile(join(directories.controllerDist, 'controller.sw.js'), 'utf8'),
	]);
	return new Map<string, string | Uint8Array>([
		['/scramjet/scramjet.js', obfuscateVendor(scramjet, 'scramjet.js')],
		['/scramjet/scramjet.wasm', wasm],
		['/controller/controller.api.js', obfuscateVendor(controllerApi, 'controller.api.js')],
		[
			'/controller/controller.inject.js',
			obfuscateVendor(controllerInject, 'controller.inject.js'),
		],
		['/controller/controller.sw.js', obfuscateVendor(controllerSw, 'controller.sw.js')],
	]);
}

const mimeTypes: Readonly<Record<string, string>> = {
	avif: 'image/avif',
	jpeg: 'image/jpeg',
	png: 'image/png',
	svg: 'image/svg+xml',
	webmanifest: 'application/manifest+json',
	wasm: 'application/wasm',
	js: 'text/javascript',
};

export function merpObfuscationPlugin(directories: VendorDirectories): Plugin {
	let staticMode = false;
	let publicDir = '';
	let runtime: Promise<Map<string, string | Uint8Array>> | undefined;
	const getRuntime = () => (runtime ??= runtimeFiles(directories));
	return {
		name: 'nuggets-merp-obfuscation',
		enforce: 'post',
		config() {
			return {
				define: {
					__NUGGETS_ROUTES__: JSON.stringify(routeMap),
				},
				build: {
					copyPublicDir: false,
					assetsDir: routeMap.assetPrefix.replace(/^\//, '').replace(/\/$/, ''),
				},
			};
		},
		configResolved(resolved) {
			staticMode = isStaticMode(resolved.mode);
			publicDir = resolved.publicDir;
		},
		configureServer(server) {
			const vendor = () => getRuntime().then((files) => files);
			server.middlewares.use((request, response, next) => {
				const pathname = (request.url ?? '/').split(/[?#]/, 1)[0] ?? '/';
				if (Object.values(routeMap.files).includes(pathname)) {
					const original = Object.keys(routeMap.files).find(
						(key) => routeMap.files[key] === pathname,
					);
					if (original && original.startsWith('/controller/')) {
						void vendor()
							.then((files) => {
								const source = files.get(original);
								if (source === undefined) return next();
								response.setHeader('Content-Type', 'text/javascript');
								response.setHeader('Cache-Control', 'no-cache');
								response.end(source);
							})
							.catch(next);
						return;
					}
					if (original && original.startsWith('/scramjet/')) {
						void vendor()
							.then(async (files) => {
								let source = files.get(original);
								source ??= await readFile(
									join(publicDir, original.replace(/^\//, '')),
								);
								response.setHeader(
									'Content-Type',
									original.endsWith('.wasm')
										? 'application/wasm'
										: 'text/javascript',
								);
								response.setHeader('Cache-Control', 'no-cache');
								response.end(source);
							})
							.catch(next);
						return;
					}
					const file = original?.replace(/^\//, '');
					if (file && publicFiles().includes(original ?? '')) {
						const type = mimeTypes[file.split('.').at(-1) ?? ''];
						if (type) response.setHeader('Content-Type', type);
						void readFile(join(publicDir, file))
							.then((source) => {
								const text = /\.(?:html?|css|json|webmanifest|xml|svg|txt)$/i.test(
									file,
								)
									? rewritePublicPaths(source.toString('utf8'))
									: source;
								response.end(text);
							})
							.catch(next);
						return;
					}
				}
				if (
					publicFiles().includes(pathname) ||
					pathname.startsWith('/scramjet/') ||
					pathname.startsWith('/controller/') ||
					pathname === '/proxy-sw.js'
				) {
					response.statusCode = 404;
					response.end();
					return;
				}
				next();
			});
		},
		transform(code, id) {
			if (/\.(?:s?css)(?:$|\?)/.test(id)) {
				return { code: rewritePublicPaths(code), map: null };
			}
			return null;
		},
		transformIndexHtml(html) {
			return rewritePublicPaths(html);
		},
		outputOptions(options) {
			const directory = routeMap.assetPrefix.replace(/^\//, '').replace(/\/$/, '');
			return {
				...options,
				entryFileNames: (chunk: { name: string }) =>
					`${directory}/${obfuscatedName(`chunk:${chunk.name}`)}-[hash].js`,
				chunkFileNames: (chunk: { name: string }) =>
					`${directory}/${obfuscatedName(`chunk:${chunk.name}`)}-[hash].js`,
				assetFileNames: (asset: { name?: string }) =>
					`${directory}/${obfuscatedName(`asset:${asset.name ?? 'asset'}`)}-[hash][extname]`,
			};
		},
		generateBundle: {
			order: 'post',
			async handler(_options, bundle) {
				for (const output of Object.values(bundle)) {
					if (output.type === 'chunk') {
						output.code = obfuscateCode(output.code, output.fileName);
					} else if (output.fileName.endsWith('.css')) {
						output.source = rewritePublicPaths(output.source.toString());
					}
				}
				if (staticMode) return;
				for (const file of publicFiles(publicDir)) {
					let source: string | Uint8Array = await readFile(
						join(publicDir, file.replace(/^\//, '')),
					);
					if (/\.(?:html?|css|json|webmanifest|xml|svg|txt)$/i.test(file)) {
						source = rewritePublicPaths(Buffer.from(source).toString('utf8'));
					}
					this.emitFile({
						type: 'asset',
						fileName: routeFile(file),
						source,
					});
				}
				for (const [file, source] of await getRuntime()) {
					this.emitFile({
						type: 'asset',
						fileName: routeFile(file),
						source,
					});
				}
			},
		},
	};
}
