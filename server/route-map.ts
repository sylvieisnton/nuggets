import { readdirSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Indraughts as transformSources } from 'merp-obfuscator';

export const obfuscationSeed = process.env.NUGGETS_OBFUSCATION_SEED || 'nuggets';

export interface RouteMap {
	readonly proxyPrefix: string;
	readonly assetPrefix: string;
	readonly relay: string;
	readonly relayConfig: string;
	readonly scramjetRewrites: string;
	readonly controllerPrefix: string;
	readonly files: Readonly<Record<string, string>>;
}

const publicDirectory = fileURLToPath(new URL('../public', import.meta.url));

export const runtimeFiles = [
	'/proxy-sw.js',
	'/scramjet/scramjet.js',
	'/scramjet/scramjet.wasm',
	'/controller/controller.api.js',
	'/controller/controller.inject.js',
	'/controller/controller.sw.js',
] as const;

export function publicFiles(directory = publicDirectory): string[] {
	const files: string[] = [];
	function walk(current: string) {
		for (const entry of readdirSync(current, { withFileTypes: true })) {
			const path = join(current, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (entry.isFile())
				files.push(`/${relative(directory, path).split('\\').join('/')}`);
		}
	}
	walk(directory);
	return files.sort();
}

function generatedNames(keys: readonly string[], scope: string): Map<string, string> {
	if (keys.length === 0) return new Map();
	const source = `(() => { ${keys
		.map((_, index) => `const n${index} = ${index};`)
		.join('\n')} return [${keys.map((_, index) => `n${index}`).join(',')}]; })();`;
	const result = transformSources(
		{ [`${scope}.js`]: source },
		{
			seed: `${obfuscationSeed}:${scope}`,
			style: 'hex',
			renameFiles: false,
			preservePublicNames: false,
			escapeCharacters: false,
		},
	);
	const map = new Map<string, string>();
	for (let index = 0; index < keys.length; index++) {
		const original = `n${index}`;
		const renamed = result.renames.find((entry) => entry.original === original);
		if (!renamed) throw new Error(`merp did not generate a name for ${keys[index]}`);
		map.set(keys[index]!, renamed.obfuscated);
	}
	return map;
}

function createRouteMap(): RouteMap {
	const files = [...new Set([...publicFiles(), ...runtimeFiles])];
	const routeKeys = [
		'proxy-prefix',
		'asset-prefix',
		'relay',
		'relay-config',
		'scramjet-rewrites',
		'controller-prefix',
	];
	const names = generatedNames([...routeKeys, ...files.map((file) => `file:${file}`)], 'routes');
	const alias = (key: string): string => {
		const value = names.get(key);
		if (!value) throw new Error(`Missing obfuscated name for ${key}`);
		return value;
	};
	const assetPrefix = `/${alias('asset-prefix')}/`;
	const mappedFiles: Record<string, string> = {};
	for (const file of files) {
		const name = `${alias(`file:${file}`)}${extname(file)}`;
		mappedFiles[file] = file === '/proxy-sw.js' ? `/${name}` : `${assetPrefix}${name}`;
	}
	const relay = `/${alias('relay')}/`;
	return {
		proxyPrefix: `/${alias('proxy-prefix')}/`,
		assetPrefix,
		relay,
		relayConfig: `${relay}${alias('relay-config')}`,
		scramjetRewrites: `/${alias('scramjet-rewrites')}/`,
		controllerPrefix: `/${alias('controller-prefix')}/`,
		files: mappedFiles,
	};
}

export const routeMap: RouteMap = createRouteMap();

export function routePath(path: string): string {
	return routeMap.files[path] ?? path;
}

export function routeFile(path: string): string {
	return routePath(path).replace(/^\//, '');
}
