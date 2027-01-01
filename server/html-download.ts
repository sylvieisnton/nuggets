import { createHash } from 'node:crypto';
import { access, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { relative, resolve } from 'node:path';
import { build, type Plugin } from 'vite';

const fileName = 'nuggets.html';
const singleDir = 'dist-single';
const singleFile = `${singleDir}/index.html`;
const stampFile = `${singleDir}/.source-hash`;
const sourceEntries = ['src', 'public', 'index.html', 'package.json', 'vite.config.ts'];

async function listFiles(path: string): Promise<string[]> {
	const info = await stat(path);
	if (!info.isDirectory()) return [path];
	const entries = await readdir(path);
	const nested = await Promise.all(entries.map((entry) => listFiles(resolve(path, entry))));
	return nested.flat();
}

async function sourceHash(root: string): Promise<string> {
	const files: string[] = [];
	for (const entry of sourceEntries) {
		try {
			files.push(...(await listFiles(resolve(root, entry))));
		} catch {}
	}
	const serverFiles = await listFiles(resolve(root, 'server'));
	files.push(...serverFiles);
	const inputs = files.filter((file) => {
		const path = relative(root, file);
		return (
			!path.startsWith('src/test/') &&
			!path.endsWith('.test.ts') &&
			path !== 'server/html-download.ts'
		);
	});
	inputs.sort();
	const hash = createHash('sha256');
	for (const file of inputs) {
		hash.update(relative(root, file));
		hash.update('\0');
		hash.update(await readFile(file));
		hash.update('\0');
	}
	return hash.digest('hex');
}

async function freshSingleFileHtml(root: string): Promise<string | undefined> {
	try {
		const source = await readFile(resolve(root, singleFile), 'utf8');
		const saved = await readFile(resolve(root, stampFile), 'utf8');
		if (saved.trim() !== (await sourceHash(root))) return undefined;
		return source;
	} catch {
		return undefined;
	}
}

async function updateSingleFileCopies(root: string, source: string): Promise<void> {
	for (const directory of ['dist', 'dist-static']) {
		const target = resolve(root, directory);
		try {
			await access(target);
		} catch {
			continue;
		}
		await writeFile(resolve(target, fileName), source);
	}
}

async function cacheSingleFileHtml(root: string, source: string): Promise<void> {
	await mkdir(resolve(root, singleDir), { recursive: true });
	await writeFile(resolve(root, singleFile), source);
	await writeFile(resolve(root, stampFile), await sourceHash(root));
	await updateSingleFileCopies(root, source);
}

async function buildSingleFileHtml(): Promise<string> {
	const result = await build({
		mode: 'static-single',
		logLevel: 'warn',
		build: {
			write: false,
			emptyOutDir: false,
		},
	});
	const outputs = Array.isArray(result) ? result : [result];
	for (const output of outputs) {
		if (!('output' in output)) continue;
		for (const item of output.output) {
			if (item.type === 'asset' && item.fileName === 'index.html') {
				return typeof item.source === 'string'
					? item.source
					: Buffer.from(item.source).toString('utf8');
			}
		}
	}
	throw new Error('The single-file build did not emit index.html.');
}

function middleware(
	root: string,
	read: () => Promise<string>,
): (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void) => void {
	return (request, response, next) => {
		const path = (request.url ?? '').split(/[?#]/, 1)[0];
		if (path !== `/${fileName}`) return next();
		if (request.method !== 'GET' && request.method !== 'HEAD') return next();
		void freshSingleFileHtml(root)
			.then((existing) => existing ?? read())
			.then(
				(source) => {
					response.statusCode = 200;
					response.setHeader('content-type', 'text/html; charset=utf-8');
					response.setHeader('content-disposition', `attachment; filename="${fileName}"`);
					response.end(request.method === 'HEAD' ? undefined : source);
				},
				(error) => next(error),
			);
	};
}

export function htmlDownload(): Plugin {
	let pending: Promise<string> | undefined;
	let mode = '';
	let root = '';
	let outDir = '';
	let writes = true;
	const html = () => {
		pending ??= buildSingleFileHtml()
			.then(async (source) => {
				await cacheSingleFileHtml(root, source);
				return source;
			})
			.catch((error) => {
				pending = undefined;
				throw error;
			});
		return pending;
	};
	return {
		name: 'nuggets-html-download',
		configResolved(config) {
			mode = config.mode;
			root = config.root;
			outDir = config.build.outDir;
			writes = config.build.write !== false;
		},
		configureServer(server) {
			server.middlewares.use(middleware(server.config.root, html));
		},
		configurePreviewServer(server) {
			server.middlewares.use(middleware(server.config.root, html));
		},
		async writeBundle() {
			if (mode === 'static-single') {
				if (!writes) return;
				const source = await readFile(resolve(root, outDir, 'index.html'), 'utf8');
				await writeFile(resolve(root, stampFile), await sourceHash(root));
				await updateSingleFileCopies(root, source);
				return;
			}
			const source = await freshSingleFileHtml(root);
			if (!source) {
				this.warn(
					`Skipping ${fileName}: run bun run build:single to generate a fresh single-file build.`,
				);
				return;
			}
			await mkdir(outDir, { recursive: true });
			await writeFile(resolve(outDir, fileName), source);
		},
	};
}
