import { absoluteUrl, moduleResolver, type ImportMap } from './imports';
import type { ModuleSources } from './protocol';
import { dataUrl, decodeText, mimeType, relayFetch } from './network';
import { rewriteScript } from './rewrite';

const maxModules = 600;
const maxCssAsset = 1024 * 1024;

export type PageContext = {
	referrer: string;
	signal?: AbortSignal;
	imports: ImportMap;
};

export async function mapLimited<T, R>(
	items: readonly T[],
	worker: (item: T) => Promise<R>,
	limit = 12,
): Promise<R[]> {
	const results: R[] = Array.from({ length: items.length });
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			while (next < items.length) {
				const index = next++;
				results[index] = await worker(items[index]);
			}
		}),
	);
	return results;
}

export async function loadScript(url: string, context: PageContext): Promise<string | undefined> {
	try {
		const response = await relayFetch(url, {
			destination: 'script',
			referrer: context.referrer,
			signal: context.signal,
		});
		if (response.status >= 400) return;
		return rewriteScript(decodeText(response.body, response.headers), {
			url: response.url,
			resolve: moduleResolver(context.imports),
		}).code;
	} catch {
		context.signal?.throwIfAborted();
	}
}

export async function loadInlineModule(
	url: string,
	source: string,
	context: PageContext,
): Promise<ModuleSources> {
	const rewritten = rewriteScript(source, {
		url: url.split('#')[0],
		module: true,
		resolve: moduleResolver(context.imports),
	});
	return {
		...(await loadModules(rewritten.imports, context)),
		[url]: [rewritten.code, 'text/javascript'],
	};
}

export async function loadModules(
	entries: readonly string[],
	context: PageContext,
	known: ReadonlySet<string> = new Set(),
): Promise<ModuleSources> {
	const modules: ModuleSources = {};
	const seen = new Set(known);
	let pending = entries.filter((url) => !seen.has(url));
	const resolve = moduleResolver(context.imports);
	while (pending.length && Object.keys(modules).length < maxModules) {
		for (const url of pending) seen.add(url);
		const found = await mapLimited(pending, async (url) => {
			try {
				const response = await relayFetch(url, {
					destination: 'script',
					referrer: context.referrer,
					signal: context.signal,
				});
				if (response.status >= 400) throw new Error(`HTTP ${response.status}`);
				const source = decodeText(response.body, response.headers);
				const type = mimeType(response.headers);
				if (type.includes('json') || type === 'text/css') {
					modules[url] = [source, type];
					return [];
				}
				const rewritten = rewriteScript(source, {
					url: response.url,
					module: true,
					resolve,
				});
				modules[url] = [rewritten.code, 'text/javascript'];
				return rewritten.imports;
			} catch {
				context.signal?.throwIfAborted();
				modules[url] = [
					`throw new TypeError(${JSON.stringify(`Could not load module ${url}`)})`,
					'text/javascript',
				];
				return [];
			}
		});
		pending = [...new Set(found.flat())].filter((url) => !seen.has(url));
	}
	return modules;
}

export async function rewriteCss(
	source: string,
	base: string,
	context: PageContext,
	depth = 0,
): Promise<string> {
	const importPattern = /@import\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?([^;]*);/gi;
	const imported = await mapLimited([...source.matchAll(importPattern)], async (match) => {
		const url = absoluteUrl(match[2], base);
		if (!url || depth > 4) return '';
		const sheet = await loadStyle(url, context, depth + 1);
		const media = match[3].trim();
		return media && !/^(layer|supports)/.test(media) ? `@media ${media}{${sheet}}` : sheet;
	});
	let index = 0;
	const flattened = source.replace(importPattern, () => imported[index++] ?? '');

	const urlPattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/gi;
	const targets = new Set<string>();
	for (const match of flattened.matchAll(urlPattern)) {
		const value = match[1] ?? match[2] ?? match[3] ?? '';
		if (value.startsWith('data:') || value.startsWith('#')) continue;
		const url = absoluteUrl(value, base);
		if (url && targets.size < 300 && !/\.(?:eot|ttf)(?:[?#]|$)/i.test(url)) targets.add(url);
	}
	const assets = new Map<string, string>();
	await mapLimited([...targets], async (url) => {
		try {
			const response = await relayFetch(url, {
				destination: 'image',
				referrer: context.referrer,
				signal: context.signal,
			});
			if (response.status < 400 && response.body.byteLength <= maxCssAsset) {
				assets.set(url, dataUrl(mimeType(response.headers), response.body));
			}
		} catch {
			context.signal?.throwIfAborted();
		}
	});
	return flattened
		.replace(urlPattern, (match, double, single, bare) => {
			const value: string = double ?? single ?? bare ?? '';
			if (value.startsWith('data:') || value.startsWith('#')) return match;
			const url = absoluteUrl(value, base);
			return `url("${(url && assets.get(url)) || 'data:,'}")`;
		})
		.replace(/@font-face\s*\{[^}]*url\("data:,"\)[^}]*\}/gi, '');
}

export async function loadStyle(url: string, context: PageContext, depth = 0): Promise<string> {
	try {
		const response = await relayFetch(url, {
			destination: 'style',
			referrer: context.referrer,
			signal: context.signal,
		});
		if (response.status >= 400) return '';
		return await rewriteCss(
			decodeText(response.body, response.headers),
			response.url,
			context,
			depth,
		);
	} catch {
		context.signal?.throwIfAborted();
		return '';
	}
}
