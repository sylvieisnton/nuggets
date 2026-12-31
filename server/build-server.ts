import { Clarino as obfuscateDirectory } from 'merp-obfuscator';
import { obfuscationSeed } from './route-map.ts';

await obfuscateDirectory({
	targets: ['server/start.ts'],
	outDir: 'dist-server',
	bundle: true,
	platform: 'node',
	external: ['vite', 'merp-obfuscator'],
	seed: obfuscationSeed,
	style: 'hex',
	renameFiles: false,
	preservePublicNames: true,
	escapeCharacters: true,
	mapFile: '.cache/merp-server-map.json',
});
