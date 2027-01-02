import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformModules, type TransformOptions } from '@sylvieisnton/merp';

function inlineWasmNames(): string[] {
	const source = readFileSync(
		fileURLToPath(
			new URL('../node_modules/@sylvieisnton/rin-transport/dist/index.js', import.meta.url),
		),
		'utf8',
	);
	return [...source.matchAll(/["'](AGFzbQ[A-Za-z0-9+/=]+)["']/g)].flatMap(([, data]) => {
		const module = new WebAssembly.Module(Buffer.from(data!, 'base64'));
		return [...WebAssembly.Module.imports(module), ...WebAssembly.Module.exports(module)].map(
			(field) => field.name,
		);
	});
}

export const reservedNames = inlineWasmNames();

export function wordOptions(seed: string): TransformOptions {
	return {
		seed,
		style: 'word',
		renameFiles: false,
		preservePublicNames: true,
		reserve: reservedNames,
	};
}

export function obfuscateSource(source: string, name: string, seed: string): string {
	const result = transformModules({ [name]: source }, wordOptions(seed));
	return result.transformed[0]?.text ?? source;
}
