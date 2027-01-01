import { transformModules } from '@sylvieisnton/merp';
import { merp } from '@sylvieisnton/merp/vite';

export function obfuscateChunks(seed: string) {
	return merp({
		seed,
		renameFiles: false,
		escapeCharacters: true,
		phase: 'generateBundle',
	});
}

export function obfuscateSource(source: string, name: string, seed: string): string {
	const result = transformModules(
		{ [name]: source },
		{
			seed,
			renameFiles: false,
			preservePublicNames: true,
			escapeCharacters: true,
		},
	);
	return result.transformed[0]?.text ?? source;
}
