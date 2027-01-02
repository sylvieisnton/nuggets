import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { rewriteWasm, transformModules, type NameMap } from '@sylvieisnton/merp';
import {
	dropConsole,
	obfuscateStrings,
	obfuscatedName as merpObfuscatedName,
} from '@sylvieisnton/merp/vite';
import { parse } from 'acorn';
import { simple } from 'acorn-walk';
import type { Plugin } from 'vite';
import { wordOptions } from './merp.ts';
import { nuggetsObfuscationOptions } from './obfuscation-options.ts';
import { obfuscationSeed, publicFiles, routeFile, routeMap, routePath } from './route-map.ts';
import { namespaceVendorScript, namespaceVendorWasm, vendorProtocol } from './vendor-protocol.ts';

export function obfuscatedName(key: string): string {
	return merpObfuscatedName(obfuscationSeed, key);
}

const maxObfuscationWorkers = 4;

export interface ObfuscationTask {
	readonly name: string;
	readonly source: string;
}

function formatSize(bytes: number): string {
	return bytes >= 1024 * 1024
		? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
		: `${(bytes / 1024).toFixed(1)} kB`;
}

function formatSeconds(milliseconds: number): string {
	return `${(milliseconds / 1000).toFixed(1)}s`;
}

function obfuscateInWorker(task: ObfuscationTask): Promise<string> {
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL('./obfuscation-worker.ts', import.meta.url), {
			workerData: { ...task, seed: obfuscationSeed },
		});
		worker.once('message', (result: string) => {
			resolve(result);
			void worker.terminate();
		});
		worker.once('error', reject);
		worker.once('exit', (code) => {
			if (code !== 0) {
				reject(new Error(`Obfuscation worker for ${task.name} exited with code ${code}.`));
			}
		});
	});
}

export async function obfuscateMany(
	tasks: readonly ObfuscationTask[],
	concurrency = Math.min(maxObfuscationWorkers, availableParallelism()),
): Promise<string[]> {
	if (tasks.length === 0) return [];
	const results = new Array<string>(tasks.length);
	const ordered = tasks
		.map((task, index) => ({ task, index }))
		.sort((a, b) => b.task.source.length - a.task.source.length);
	const started = performance.now();
	let next = 0;
	const run = async (): Promise<void> => {
		for (;;) {
			const entry = ordered[next];
			if (!entry) return;
			next++;
			const taskStarted = performance.now();
			console.log(`[obfuscate] ${entry.task.name} (${formatSize(entry.task.source.length)})`);
			const result = await obfuscateInWorker(entry.task);
			results[entry.index] = result;
			console.log(
				`[obfuscate] ${entry.task.name} done in ${formatSeconds(performance.now() - taskStarted)}`,
			);
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(Math.max(1, concurrency), ordered.length) }, () => run()),
	);
	console.log(
		`[obfuscate] ${tasks.length} files in ${formatSeconds(performance.now() - started)}`,
	);
	return results;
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

export function rewriteAbsoluteContentUrls(html: string): string {
	return html.replace(
		/(content="https?:\/\/[^/"]+)(\/[^"?#]*)/g,
		(_match, origin: string, path: string) => `${origin}${routePath(path)}`,
	);
}

export function isStaticMode(mode: string): boolean {
	return mode === 'static-sw' || mode === 'static-single';
}

export interface VendorDirectories {
	readonly scramjetDist: string;
	readonly controllerDist: string;
}

async function readRuntime(directories: VendorDirectories) {
	const [scramjet, wasm, controllerApi, controllerInject, controllerSw] = await Promise.all([
		readFile(join(directories.scramjetDist, 'scramjet.js'), 'utf8'),
		readFile(join(directories.scramjetDist, 'scramjet.wasm')),
		readFile(join(directories.controllerDist, 'controller.api.js'), 'utf8'),
		readFile(join(directories.controllerDist, 'controller.inject.js'), 'utf8'),
		readFile(join(directories.controllerDist, 'controller.sw.js'), 'utf8'),
	]);
	const scripts = {
		'/scramjet/scramjet.js': rewriteVendorPaths(scramjet),
		'/controller/controller.api.js': rewriteVendorPaths(controllerApi),
		'/controller/controller.inject.js': rewriteVendorPaths(controllerInject),
		'/controller/controller.sw.js': rewriteVendorPaths(controllerSw),
	};
	return { scripts, wasm };
}

async function devRuntime(directories: VendorDirectories) {
	const { scripts, wasm } = await readRuntime(directories);
	const tasks = Object.entries(scripts).map(([name, source]) => ({ name, source }));
	const results = await obfuscateMany(tasks);
	const files = new Map<string, string | Uint8Array>();
	tasks.forEach(({ name }, index) => files.set(name, results[index]!));
	return files.set('/scramjet/scramjet.wasm', wasm);
}

const sharedRuntimeProperties = [
	'scramjetConfig',
	'scramjetPath',
	'injectScramjet',
	'loadScramjetWasm',
	'SCRAMJETCLIENT',
	'SCRAMJETCLIENTNAME',
	'SCRAMJET_SCRIPT_URL',
	'ScramjetClient',
	'ScramjetFetchHandler',
	'ScramjetHeaders',
];

function transformControllerScripts(source: string, nameMap: NameMap): string {
	const edits: { start: number; end: number; text: string }[] = [];
	simple(parse(source, { ecmaVersion: 'latest' }), {
		TemplateLiteral({ quasis }) {
			const parts = quasis.map((part) => part.value.cooked);
			if (!/^\s*(document\.querySelectorAll\(|\(\(\)=>\{)/.test(parts[0] ?? '')) return;
			let marker = '__INTERPOLATION__';
			while (parts.some((part) => part?.includes(marker))) marker += '_';
			const { transformed } = transformModules(
				{ 'embedded.js': parts.join(marker) },
				{ ...wordOptions(obfuscationSeed), renameLocalProperties: false },
				{ ...nameMap, bindings: [] },
			);
			const rewritten = transformed[0]!.text.split(marker);
			if (rewritten.length !== parts.length) throw new Error('Invalid controller template');
			quasis.forEach(({ start, end }, index) => {
				const text = JSON.stringify(rewritten[index])
					.slice(1, -1)
					.replace(/`|\$\{/g, '\\$&');
				edits.push({ start, end, text });
			});
		},
	});
	for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
		source = source.slice(0, start) + text + source.slice(end);
	}
	return source;
}

async function buildRuntime(directories: VendorDirectories) {
	const { scripts, wasm } = await readRuntime(directories);
	const rewriteProtocol = vendorProtocol();
	const productionScripts = Object.fromEntries(
		Object.entries(scripts).map(([file, source]) => [
			file,
			rewriteProtocol(dropConsole(source, 'vendor.js')),
		]),
	);
	const module = new WebAssembly.Module(wasm);
	const fields = [...WebAssembly.Module.imports(module), ...WebAssembly.Module.exports(module)];
	const { transformed, nameMap } = transformModules(productionScripts, {
		...wordOptions(obfuscationSeed),
		preservePublicNames: false,
		properties: [
			...sharedRuntimeProperties,
			...fields.filter((field) => field.kind === 'function').map((field) => field.name),
		],
	});
	const files = new Map<string, string | Uint8Array>();
	for (const { filename, text } of transformed) {
		const script =
			filename === '/controller/controller.api.js'
				? transformControllerScripts(text, nameMap)
				: text;
		files.set(
			filename,
			obfuscateStrings(
				namespaceVendorScript(script),
				'/node_modules/vendor.js',
				nuggetsObfuscationOptions(),
				obfuscationSeed,
			),
		);
	}
	files.set('/scramjet/scramjet.wasm', rewriteWasm(namespaceVendorWasm(wasm), nameMap));
	return { files, nameMap: { ...nameMap, bindings: [] } };
}

export function vendorRuntime(directories: VendorDirectories) {
	let runtime: ReturnType<typeof buildRuntime> | undefined;
	const load = () => (runtime ??= buildRuntime(directories));
	return {
		dev: () => devRuntime(directories),
		files: async () => (await load()).files,
		nameMap: async () => (await load()).nameMap,
	};
}

export type VendorRuntime = ReturnType<typeof vendorRuntime>;

const mimeTypes: Readonly<Record<string, string>> = {
	avif: 'image/avif',
	jpeg: 'image/jpeg',
	png: 'image/png',
	svg: 'image/svg+xml',
	webmanifest: 'application/manifest+json',
	wasm: 'application/wasm',
	js: 'text/javascript',
};

export function aliasedAssets(vendorRuntime: VendorRuntime): Plugin {
	let staticMode = false;
	let publicDir = '';
	let runtime: Promise<Map<string, string | Uint8Array>> | undefined;
	const getRuntime = () => (runtime ??= vendorRuntime.dev());
	return {
		name: 'nuggets-aliased-assets',
		enforce: 'post',
		config() {
			return {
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
			return rewriteAbsoluteContentUrls(rewritePublicPaths(html));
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
					if (output.type === 'asset' && output.fileName.endsWith('.css')) {
						output.source = rewritePublicPaths(output.source.toString());
					}
				}
				if (staticMode) return;
				const runtime = await vendorRuntime.files();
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
				for (const [file, source] of runtime) {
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
