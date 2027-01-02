import { fileURLToPath } from 'node:url';
import { normalizePath, type Plugin } from 'vite';
import * as paths from '../src/shared/paths.ts';
import { routeMap } from './route-map.ts';

const pathsModule = normalizePath(
	fileURLToPath(new URL('../src/shared/paths.ts', import.meta.url)),
);

export function clientPaths(): Plugin {
	return {
		name: 'nuggets-client-paths',
		load(id) {
			if (id !== pathsModule) return;
			const { files, ...prefixes } = routeMap;
			const routes: Readonly<Record<string, string>> = prefixes;
			return Object.entries(paths)
				.map(([name, path]) => {
					const value = Object.hasOwn(routes, name) ? routes[name] : files[path];
					if (!value) throw new Error(`Missing route for ${name}: ${path}`);
					return `export const ${name} = ${JSON.stringify(value)};`;
				})
				.join('\n');
		},
	};
}
