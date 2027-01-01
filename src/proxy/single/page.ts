import { adblockCosmeticStyle } from '../../adblock';
import { shouldTreatAsHtml } from '../html-mime';
import { absoluteUrl, emptyImportMap, moduleResolver, type ImportMap } from './imports';
import { cookieJar, dataUrl, decodeText, mimeType, relayFetch } from './network';
import type { RuntimeConfig } from './protocol';
import {
	loadModules,
	loadScript,
	loadStyle,
	mapLimited,
	rewriteCss,
	type PageContext,
} from './resources';
import { rewriteScript } from './rewrite';
import { frameRuntime } from './runtime-source';

const policy = [
	"default-src data: blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
	'connect-src data: blob:',
].join('; ');

const scriptTypes = new Set([
	'',
	'text/javascript',
	'application/javascript',
	'application/x-javascript',
	'application/ecmascript',
	'text/ecmascript',
]);

export type StorageAreas = {
	local: Map<string, Record<string, string>>;
	session: Map<string, Record<string, string>>;
};

export type PageRequest = {
	url: string;
	method?: string;
	body?: ArrayBuffer;
	contentType?: string;
	referrer?: string;
	depth: number;
	signal?: AbortSignal;
	storage: StorageAreas;
};

export type Page = {
	url: string;
	html: string;
	title: string;
	icon: string;
	imports: ImportMap;
};

function escapeText(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

function viewer(url: string, type: string, body: ArrayBuffer, headers: Headers): string {
	const name = new URL(url).pathname.split('/').at(-1) || url;
	let content: string;
	if (type.startsWith('image/')) content = `<img src="${dataUrl(type, body)}" alt="">`;
	else if (type.startsWith('video/')) {
		content = `<video controls autoplay src="${dataUrl(type, body)}"></video>`;
	} else if (type.startsWith('audio/')) {
		content = `<audio controls autoplay src="${dataUrl(type, body)}"></audio>`;
	} else if (type.startsWith('text/') || /json|xml|javascript/.test(type)) {
		content = `<pre>${escapeText(decodeText(body, headers))}</pre>`;
	} else {
		content = `<p><a download="${escapeText(name)}" href="${dataUrl(type, body)}">Download ${escapeText(name)}</a></p>`;
	}
	return `<!doctype html><html><head><title>${escapeText(name)}</title><style>:root{color-scheme:light dark}img,video{max-width:100%}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body>${content}</body></html>`;
}

function readImportMaps(doc: Document, base: string): ImportMap {
	const map = emptyImportMap();
	for (const script of doc.querySelectorAll('script[type="importmap"]')) {
		try {
			const { imports = {} } = JSON.parse(script.textContent ?? '') as {
				imports?: Record<string, unknown>;
			};
			for (const [key, value] of Object.entries(imports)) {
				if (typeof value !== 'string') continue;
				const target = absoluteUrl(value, base);
				const source = /^(\.{0,2}\/|https?:)/.test(key) ? absoluteUrl(key, base) : key;
				if (!target || !source) continue;
				if (source.endsWith('/')) map.prefixes.push([source, target]);
				else map.exact.set(source, target);
			}
		} catch {}
		script.remove();
	}
	map.prefixes.sort((a, b) => b[0].length - a[0].length);
	return map;
}

function isDataUrl(value: string): boolean {
	return /^\s*data:/i.test(value);
}

async function readDataUrl(value: string): Promise<string> {
	try {
		return await (await fetch(value.trim())).text();
	} catch {
		return '';
	}
}

async function processStyles(doc: Document, base: string, context: PageContext): Promise<void> {
	const links = [...doc.querySelectorAll('link[rel~="stylesheet" i][href]')];
	await mapLimited(links, async (link) => {
		const url = absoluteUrl(link.getAttribute('href') ?? '', base);
		const alternate = link.matches('[rel~="alternate" i], [disabled]');
		const href = link.getAttribute('href') ?? '';
		const style = doc.createElement('style');
		const media = link.getAttribute('media');
		if (media && media !== 'print') style.media = media;
		if (!alternate && isDataUrl(href)) {
			style.textContent = await rewriteCss(await readDataUrl(href), base, context);
		} else if (url && !alternate) style.textContent = await loadStyle(url, context);
		link.replaceWith(style);
	});
	await mapLimited([...doc.querySelectorAll('style')], async (style) => {
		if (!/url\(|@import/i.test(style.textContent ?? '')) return;
		style.textContent = await rewriteCss(style.textContent ?? '', base, context);
	});
	await mapLimited([...doc.querySelectorAll('[style*="url("]')], async (element) => {
		element.setAttribute(
			'style',
			await rewriteCss(element.getAttribute('style') ?? '', base, context),
		);
	});
}

async function processScripts(
	doc: Document,
	base: string,
	context: PageContext,
): Promise<string[]> {
	const entries: string[] = [];
	const resolve = moduleResolver(context.imports);
	await mapLimited([...doc.querySelectorAll('script')], async (script) => {
		const type = script.getAttribute('type')?.trim().toLowerCase() ?? '';
		const module = type === 'module';
		if (!module && !scriptTypes.has(type)) return;
		script.removeAttribute('nonce');
		script.removeAttribute('integrity');
		script.removeAttribute('crossorigin');
		const source = script.getAttribute('src');
		if (source !== null && isDataUrl(source)) {
			if (module) return;
			const code = await readDataUrl(source);
			const rewritten = rewriteScript(code, { url: base, resolve }).code;
			if (rewritten !== code) {
				script.setAttribute('src', dataUrl('text/javascript;charset=utf-8', rewritten));
			}
			return;
		}
		if (source !== null) {
			const url = absoluteUrl(source, base);
			script.removeAttribute('src');
			if (!url) return;
			if (module) {
				entries.push(url);
				script.textContent = `import ${JSON.stringify(url)};`;
				return;
			}
			const code = await loadScript(url, context);
			if (code === undefined) return;
			script.setAttribute('data-n-src', url);
			script.setAttribute('src', dataUrl('text/javascript;charset=utf-8', code));
			return;
		}
		const rewritten = rewriteScript(script.textContent ?? '', { url: base, module, resolve });
		entries.push(...rewritten.imports);
		script.textContent = rewritten.code.replace(/<\/(script)/gi, '<\\/$1');
	});
	for (const element of doc.querySelectorAll('*')) {
		for (const { name, value } of [...element.attributes]) {
			if (!name.startsWith('on') || !/\b(?:location|top|parent)\b/.test(value)) continue;
			element.setAttribute(name, rewriteScript(value, { url: base }).code);
		}
	}
	return entries;
}

function deferResources(doc: Document): void {
	const selectors =
		'img, source, video, audio, track, iframe, frame, embed, input[type=image], use, image';
	for (const element of doc.querySelectorAll(selectors)) {
		const svgRef = element.tagName === 'use' || element.tagName === 'image';
		for (const name of svgRef ? ['href', 'xlink:href'] : ['src', 'srcset', 'poster']) {
			const value = element.getAttribute(name);
			if (value === null || /^(data|blob|about):/i.test(value.trim())) continue;
			if (svgRef && /^\s*#/.test(value)) continue;
			element.setAttribute(`data-n-${name}`, value);
			element.removeAttribute(name);
		}
	}
}

async function loadIcon(doc: Document, base: string, context: PageContext): Promise<string> {
	const links = [...doc.querySelectorAll('link[rel][href]')].filter((link) =>
		/icon/i.test(link.getAttribute('rel') ?? ''),
	);
	const preferred =
		links.find((link) =>
			(link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/).includes('icon'),
		) ?? links[0];
	const href = preferred?.getAttribute('href')?.trim();
	if (href && /^data:image\//i.test(href)) return href;
	const url = absoluteUrl(href || '/favicon.ico', base);
	if (!url) return '';
	try {
		const response = await relayFetch(url, {
			destination: 'image',
			referrer: context.referrer,
			signal: AbortSignal.timeout(4000),
		});
		const type = mimeType(response.headers);
		if (response.status >= 400 || type.startsWith('text/html')) return '';
		return dataUrl(type || 'image/x-icon', response.body);
	} catch {
		return '';
	}
}

export async function buildPage(request: PageRequest, redirects = 0): Promise<Page> {
	const response = await relayFetch(request.url, {
		method: request.method,
		body: request.body,
		headers: request.contentType ? [['content-type', request.contentType]] : [],
		destination: request.depth ? 'iframe' : 'document',
		topLevel: request.depth === 0,
		referrer: request.referrer,
		signal: request.signal,
	});
	const url = new URL(response.url);
	url.hash = url.hash || new URL(request.url).hash;
	const type = mimeType(response.headers);
	const isHtml =
		!type ||
		type === 'text/html' ||
		type === 'application/xhtml+xml' ||
		shouldTreatAsHtml(url, type);
	const source = isHtml
		? decodeText(response.body, response.headers)
		: viewer(url.href, type, response.body, response.headers);
	const doc = new DOMParser().parseFromString(source, 'text/html');
	const declaredBase = doc.querySelector('base[href]')?.getAttribute('href');
	const base = (declaredBase && absoluteUrl(declaredBase, url.href)) || url.href;

	const refresh = doc.querySelector('meta[http-equiv="refresh" i]')?.getAttribute('content');
	const refreshMatch = /^\s*(\d*)\s*[;,]\s*url\s*=\s*['"]?([^'"]+)/i.exec(refresh ?? '');
	if (isHtml && refreshMatch && Number(refreshMatch[1]) <= 1 && redirects < 3) {
		const target = absoluteUrl(refreshMatch[2], base);
		const inNoscript = doc.querySelector('noscript meta[http-equiv="refresh" i]');
		if (target && target !== url.href && !inNoscript) {
			return buildPage(
				{ ...request, url: target, method: 'GET', body: undefined, contentType: undefined },
				redirects + 1,
			);
		}
	}
	for (const element of doc.querySelectorAll(
		'base, noscript, meta[http-equiv="refresh" i], meta[http-equiv="content-security-policy" i], meta[charset], link[rel~="preload" i], link[rel~="modulepreload" i], link[rel~="prefetch" i], link[rel~="preconnect" i], link[rel~="dns-prefetch" i], link[rel~="manifest" i]',
	)) {
		element.remove();
	}

	const context: PageContext = {
		referrer: url.href,
		signal: request.signal,
		imports: readImportMaps(doc, base),
	};
	const icon = isHtml && !request.depth ? loadIcon(doc, base, context) : Promise.resolve('');
	for (const element of doc.querySelectorAll('link[rel*="icon" i]')) element.remove();
	const [entries] = await Promise.all([
		processScripts(doc, base, context),
		isHtml ? processStyles(doc, base, context) : undefined,
	]);
	if (isHtml) deferResources(doc);
	const modules = await loadModules(entries, context);

	const config: RuntimeConfig = {
		url: url.href,
		base,
		depth: request.depth,
		modules,
		imports: { exact: [...context.imports.exact], prefixes: context.imports.prefixes },
		cookies: cookieJar.header(url, true),
		local: request.storage.local.get(url.origin) ?? {},
		session: request.storage.session.get(url.origin) ?? {},
	};
	const head: HTMLElement[] = [];
	const charset = doc.createElement('meta');
	charset.setAttribute('charset', 'utf-8');
	const security = doc.createElement('meta');
	security.httpEquiv = 'Content-Security-Policy';
	security.content = policy;
	const baseElement = doc.createElement('base');
	baseElement.setAttribute('href', base);
	const runtime = doc.createElement('script');
	const json = JSON.stringify(config).replace(/</g, '\\u003c');
	runtime.textContent = `window.__nConfig=${json};\n${frameRuntime}`.replace(
		/<\/(script)/gi,
		'<\\/$1',
	);
	head.push(charset, security, baseElement, runtime);
	doc.head.prepend(...head);
	const css = adblockCosmeticStyle(url.href);
	if (css) {
		const style = doc.createElement('style');
		style.textContent = css;
		doc.head.append(style);
	}
	return {
		url: url.href,
		html: `<!doctype html>${doc.documentElement.outerHTML}`,
		title: doc.title || url.hostname,
		icon: await icon,
		imports: context.imports,
	};
}
