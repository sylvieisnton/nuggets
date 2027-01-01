import { moduleResolver } from '../imports';
import type { ModuleSources, ResourceKind } from '../protocol';
import { call, config, define, isWeb, resolveUrl } from './bridge';
import { ensureBase } from './location';

const xlinkNamespace = 'http://www.w3.org/1999/xlink';
const nativeSet = Element.prototype.setAttribute;
const nativeGet = Element.prototype.getAttribute;
const nativeRemove = Element.prototype.removeAttribute;
const nativeSetNS = Element.prototype.setAttributeNS;
const nativeGetNS = Element.prototype.getAttributeNS;
const nativeRemoveNS = Element.prototype.removeAttributeNS;
const nativeLinkRel = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'rel');
const nativeSetProperty = CSSStyleDeclaration.prototype.setProperty;
const nativeRemoveProperty = CSSStyleDeclaration.prototype.removeProperty;
const nativeCssText = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, 'cssText');
const nativeTextContent = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
const nativeInnerHTML = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
const nativeOuterHTML = Object.getOwnPropertyDescriptor(Element.prototype, 'outerHTML');
const nativeShadowInnerHTML = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'innerHTML');
const nativeInsertAdjacentHTML = Element.prototype.insertAdjacentHTML;
const nativeInsertAdjacentElement = Element.prototype.insertAdjacentElement;
const nativeCreateContextualFragment = Range.prototype.createContextualFragment;
const nativeAppendChild = Node.prototype.appendChild;
const nativeInsertBefore = Node.prototype.insertBefore;
const nativeRemoveChild = Node.prototype.removeChild;
const nativeReplaceChild = Node.prototype.replaceChild;
const nativeElementRemove = Element.prototype.remove;
const nativeReplaceWith = Element.prototype.replaceWith;
const nativeAppend = Element.prototype.append;
const nativePrepend = Element.prototype.prepend;
const nativeReplaceChildren = Element.prototype.replaceChildren;
const preloadLink = /preload|prefetch|prerender/i;
const attributes: Readonly<Record<string, readonly string[]>> = {
	IMG: ['src', 'srcset'],
	SOURCE: ['src', 'srcset'],
	VIDEO: ['src', 'poster'],
	AUDIO: ['src'],
	TRACK: ['src'],
	INPUT: ['src'],
	EMBED: ['src'],
	SCRIPT: ['src'],
	LINK: ['href'],
	IFRAME: ['src'],
	FRAME: ['src'],
	USE: ['href', 'xlink:href'],
	IMAGE: ['href', 'xlink:href'],
};
const installed = new Set<string>();
const blobs = new Map<string, Promise<string>>();
const pending = new WeakMap<Element, Map<string, string>>();
const styleSources = new WeakMap<HTMLStyleElement, string>();
const styleProxies = new WeakMap<CSSStyleDeclaration, CSSStyleDeclaration>();
const versions = new WeakMap<object, Map<string, number>>();
let orderedScripts: Promise<unknown> = Promise.resolve();
const resolveModule = moduleResolver({
	exact: new Map(config.imports.exact),
	prefixes: config.imports.prefixes,
});

export function installModules(modules: ModuleSources): void {
	const imports: Record<string, string> = {};
	for (const [url, [source, type]] of Object.entries(modules)) {
		if (installed.has(url)) continue;
		installed.add(url);
		imports[url] = URL.createObjectURL(new Blob([source], { type }));
	}
	if (!Object.keys(imports).length) return;
	const map = document.createElement('script');
	map.type = 'importmap';
	map.textContent = JSON.stringify({ imports });
	document.head.append(map);
}

const nativeImport = new Function('url', 'options', 'return import(url, options)') as (
	url: string,
	options?: unknown,
) => Promise<unknown>;

async function importModule(specifier: unknown, base: string, options?: unknown): Promise<unknown> {
	const text = String(specifier);
	const target = resolveModule(text, base);
	const url = target === undefined ? undefined : resolveUrl(target, base);
	if (!isWeb(url)) return nativeImport(text, options);
	if (!installed.has(url.href)) {
		installModules(await call('modules', { url: url.href, known: [...installed] }));
	}
	return nativeImport(url.href, options);
}

function resource(url: string, kind: ResourceKind): Promise<string> {
	const key = `${kind}:${url}`;
	let blob = blobs.get(key);
	if (!blob) {
		blob = call('resource', { url, kind }).then(({ body, type }) =>
			URL.createObjectURL(new Blob([body], { type })),
		);
		blob.catch(() => blobs.delete(key));
		blobs.set(key, blob);
	}
	return blob;
}

function chooseSource(srcset: string): string {
	const wanted = innerWidth * devicePixelRatio;
	const candidates = [...srcset.matchAll(/\s*([^\s,]\S*?)(?:\s+([\d.]+)([wx]))?\s*(?:,|$)/g)]
		.map(([, url, size, unit]) => ({
			url,
			size: unit === 'w' ? Number(size) / wanted : Number(size ?? 1) / devicePixelRatio,
		}))
		.sort((a, b) => a.size - b.size);
	return (candidates.find(({ size }) => size >= 1) ?? candidates.at(-1))?.url ?? '';
}

function fire(element: Element, type: 'load' | 'error'): void {
	element.dispatchEvent(new Event(type));
}

function linkRel(element: Element): string {
	return (nativeGet.call(element, 'data-n-rel') ?? nativeLinkRel?.get?.call(element) ?? '')
		.toString()
		.toLowerCase();
}

function setLinkRel(element: Element, value: string): void {
	if (preloadLink.test(value)) {
		nativeSet.call(element, 'data-n-rel', value);
		nativeRemove.call(element, 'rel');
		if (nativeGet.call(element, 'data-n-href') !== null) {
			setTimeout(() => fire(element, 'load'));
		}
		return;
	}
	nativeRemove.call(element, 'data-n-rel');
	nativeSet.call(element, 'rel', value);
	const stored = nativeGet.call(element, 'data-n-href');
	if (/\bstylesheet\b/i.test(value) && stored !== null) load(element, 'href', stored);
}

function storedName(name: string): string {
	return `data-n-${name}`;
}

function tagName(element: Element): string {
	return element.tagName.toUpperCase();
}

function removeResourceAttribute(element: Element, name: string): void {
	if (name === 'xlink:href') nativeRemoveNS.call(element, xlinkNamespace, 'href');
	else nativeRemove.call(element, name);
}

function setResourceAttribute(element: Element, name: string, value: string): void {
	if (name === 'xlink:href') nativeSetNS.call(element, xlinkNamespace, 'xlink:href', value);
	else nativeSet.call(element, name, value);
}

function load(element: Element, name: string, value: string): void {
	const tag = tagName(element);
	if (tag === 'USE' && name.endsWith('href') && /^\s*#/.test(value)) {
		pending.get(element)?.delete(name);
		nativeRemove.call(element, storedName(name));
		setResourceAttribute(element, name, value);
		return;
	}
	const url = resolveUrl(name === 'srcset' ? chooseSource(value) : value);
	if (!isWeb(url)) {
		pending.get(element)?.delete(name);
		nativeRemove.call(element, storedName(name));
		setResourceAttribute(element, name, value);
		return;
	}
	const requested = pending.get(element) ?? new Map<string, string>();
	pending.set(element, requested);
	if (requested.get(name) === value) return;
	requested.set(name, value);
	nativeSet.call(element, storedName(name), value);
	removeResourceAttribute(element, name);
	const current = () => requested.get(name) === value;
	const failed = () => {
		if (current()) fire(element, 'error');
	};

	if (tag === 'IFRAME' || tag === 'FRAME') {
		void call('document', { url: url.href, depth: config.depth + 1 }).then((html) => {
			if (current()) nativeSet.call(element, 'srcdoc', html);
		}, failed);
		return;
	}
	if (tag === 'LINK') {
		const rel = linkRel(element);
		if (/\bstylesheet\b/.test(rel)) {
			void resource(url.href, 'style').then((blob) => {
				if (current()) nativeSet.call(element, name, blob);
			}, failed);
		} else {
			requested.delete(name);
			if (preloadLink.test(rel)) {
				nativeSet.call(element, 'data-n-rel', rel);
				nativeRemove.call(element, 'rel');
				setTimeout(() => fire(element, 'load'));
			}
		}
		return;
	}
	if (tag === 'SCRIPT') {
		const script = element as HTMLScriptElement;
		if (script.type === 'module') {
			void importModule(url.href, url.href).then(() => fire(element, 'load'), failed);
			return;
		}
		const fetched = resource(url.href, 'script');
		const previous = orderedScripts;
		const apply = fetched.then(
			async (blob) => {
				if (!script.async) await previous;
				if (current()) nativeSet.call(element, name, blob);
			},
			() => failed(),
		);
		orderedScripts = Promise.allSettled([previous, apply]);
		return;
	}
	void resource(url.href, 'asset').then((blob) => {
		if (!current()) return;
		const value = tag === 'USE' && url.hash ? `${blob}${url.hash}` : blob;
		setResourceAttribute(element, name === 'srcset' && tag === 'IMG' ? 'src' : name, value);
		if (tag === 'SOURCE') {
			const media = element.parentElement;
			if (media instanceof HTMLMediaElement) media.load();
		}
	}, failed);
}

function scan(element: Element): void {
	const tag = tagName(element);
	for (const name of attributes[tag] ?? []) {
		const stored = nativeGet.call(element, storedName(name));
		const actual =
			name === 'xlink:href'
				? nativeGetNS.call(element, xlinkNamespace, 'href')
				: nativeGet.call(element, name);
		if (actual === null) {
			if (stored !== null) load(element, name, stored);
		} else if (!/^(data|blob|about|javascript):/i.test(actual.trim())) {
			removeResourceAttribute(element, name);
			load(element, name, actual);
		}
	}
}

const remoteCssUrl = /url\(\s*(["']?)(?!data:|blob:|#)([^"')]+)\1\s*\)/i;

function hasRemoteCssUrl(value: string): boolean {
	return remoteCssUrl.test(value);
}

function readText(node: Node): string {
	return (nativeTextContent?.get?.call(node) as string | null) ?? node.textContent ?? '';
}

function writeText(node: Node, value: string): void {
	nativeTextContent?.set?.call(node, value);
}

async function rewriteCssAssets(source: string): Promise<string> {
	const pattern = /url\(\s*(["']?)(?!data:|blob:|#)([^"')]+)\1\s*\)/gi;
	const targets = [...new Set([...source.matchAll(pattern)].map((match) => match[2]))];
	if (!targets.length) return source;
	const assets = new Map(
		await Promise.all(
			targets.map(async (target) => {
				const url = resolveUrl(target);
				const blob = isWeb(url) ? await resource(url.href, 'asset').catch(() => '') : '';
				return [target, blob && isWeb(url) ? `${blob}${url.hash}` : 'data:,'] as const;
			}),
		),
	);
	return source
		.replace(
			pattern,
			(match, _quote, target: string) => `url("${assets.get(target) ?? match}")`,
		)
		.replace(/@font-face\s*\{[^}]*url\("data:,"\)[^}]*\}/gi, '');
}

function deferStyle(style: HTMLStyleElement, source = readText(style)): void {
	if (!hasRemoteCssUrl(source)) return;
	if (styleSources.get(style) === source && readText(style) === '') return;
	styleSources.set(style, source);
	writeText(style, '');
	void rewriteCssAssets(source).then(
		(rewritten) => {
			if (styleSources.get(style) !== source) return;
			styleSources.delete(style);
			writeText(style, rewritten);
		},
		() => {
			if (styleSources.get(style) !== source) return;
			styleSources.delete(style);
			writeText(style, source);
		},
	);
}

function loadStyleAssets(style: HTMLStyleElement): void {
	const source = styleSources.get(style) ?? readText(style);
	if (source === '' && styleSources.has(style)) return;
	deferStyle(style, source);
}

function revision(target: object, key: string): number {
	return versions.get(target)?.get(key) ?? 0;
}

function nextRevision(target: object, key: string): number {
	let map = versions.get(target);
	if (!map) versions.set(target, (map = new Map()));
	const next = (map.get(key) ?? 0) + 1;
	map.set(key, next);
	return next;
}

function applyCssValue(
	target: object,
	key: string,
	value: string,
	apply: (value: string) => void,
): void {
	if (!hasRemoteCssUrl(value)) {
		nextRevision(target, key);
		apply(value);
		return;
	}
	const turn = nextRevision(target, key);
	void rewriteCssAssets(value).then((rewritten) => {
		if (revision(target, key) === turn) apply(rewritten);
	});
}

function wrapStyle(style: CSSStyleDeclaration): CSSStyleDeclaration {
	const existing = styleProxies.get(style);
	if (existing) return existing;
	const proxy = new Proxy(style, {
		get(target, name) {
			if (name === 'setProperty') {
				return (property: string, value: string | null, priority = '') => {
					const text = value === null ? '' : String(value);
					applyCssValue(target, `property:${property}`, text, (rewritten) =>
						nativeSetProperty.call(target, property, rewritten, priority),
					);
				};
			}
			if (name === 'removeProperty') {
				return (property: string) => {
					nextRevision(target, `property:${property}`);
					return nativeRemoveProperty.call(target, property);
				};
			}
			const value = Reflect.get(target, name, target);
			return typeof value === 'function' ? value.bind(target) : value;
		},
		set(target, name, value) {
			if (name === 'cssText') {
				applyCssValue(target, 'cssText', String(value), (rewritten) =>
					nativeCssText?.set?.call(target, rewritten),
				);
				return true;
			}
			if (typeof name === 'string' && hasRemoteCssUrl(String(value))) {
				applyCssValue(target, `property:${name}`, String(value), (rewritten) => {
					Reflect.set(target, name, rewritten);
				});
				return true;
			}
			nextRevision(target, `property:${String(name)}`);
			return Reflect.set(target, name, value);
		},
	});
	styleProxies.set(style, proxy);
	return proxy;
}

function patchStyleProperty(target: object): void {
	const descriptor = Object.getOwnPropertyDescriptor(target, 'style');
	if (!descriptor?.get) return;
	define(target, 'style', {
		enumerable: descriptor.enumerable,
		get(this: object) {
			const style = descriptor.get?.call(this) as CSSStyleDeclaration | null;
			return style ? wrapStyle(style) : style;
		},
		set(this: object, value: unknown) {
			const text = String(value);
			if (hasRemoteCssUrl(text)) {
				const style = descriptor.get?.call(this) as CSSStyleDeclaration | null;
				if (style) {
					applyCssValue(style, 'cssText', text, (rewritten) =>
						descriptor.set?.call(this, rewritten),
					);
					return;
				}
			}
			descriptor.set?.call(this, value);
		},
	});
}

function patchStyleDeclarations(): void {
	for (const target of [
		HTMLElement.prototype,
		SVGElement.prototype,
		MathMLElement.prototype,
		CSSStyleRule.prototype,
	]) {
		patchStyleProperty(target);
	}
	const cssTextSet = nativeCssText?.set;
	if (cssTextSet) {
		define(CSSStyleDeclaration.prototype, 'cssText', {
			enumerable: nativeCssText.enumerable,
			get(this: CSSStyleDeclaration) {
				return nativeCssText.get?.call(this);
			},
			set(this: CSSStyleDeclaration, value: string) {
				applyCssValue(this, 'cssText', String(value), (rewritten) =>
					cssTextSet.call(this, rewritten),
				);
			},
		});
	}
	define(CSSStyleDeclaration.prototype, 'setProperty', {
		writable: true,
		value: function (property: string, value: string | null, priority = '') {
			const text = value === null ? '' : String(value);
			applyCssValue(this, `property:${property}`, text, (rewritten) =>
				nativeSetProperty.call(this, property, rewritten, priority),
			);
		},
	});
	define(CSSStyleDeclaration.prototype, 'removeProperty', {
		writable: true,
		value: function (property: string) {
			nextRevision(this, `property:${property}`);
			return nativeRemoveProperty.call(this, property);
		},
	});
}

const selector = Object.keys(attributes).join(',').toLowerCase();

function deferStyleAttribute(element: Element): void {
	const style = nativeGet.call(element, 'style');
	if (style === null || !hasRemoteCssUrl(style)) return;
	const turn = nextRevision(element, 'style');
	nativeRemove.call(element, 'style');
	void rewriteCssAssets(style).then((rewritten) => {
		if (revision(element, 'style') === turn) nativeSet.call(element, 'style', rewritten);
	});
}

function prepareElement(element: Element): void {
	if (element instanceof HTMLStyleElement) {
		deferStyle(element);
	} else {
		const style = nativeGet.call(element, 'style');
		if (style !== null && hasRemoteCssUrl(style)) deferStyleAttribute(element);
	}
	if (attributes[tagName(element)]) scan(element);
}

function prepareTree(root: ParentNode): void {
	if (root instanceof Element) prepareElement(root);
	for (const element of root.querySelectorAll('*')) prepareElement(element);
}

function visit(node: Node): void {
	if (node instanceof Element) prepareTree(node);
	else if (node instanceof Text && node.parentElement instanceof HTMLStyleElement) {
		deferStyle(node.parentElement, node.data);
	}
}

function setHTML(
	target: Element | ShadowRoot,
	value: string,
	native: PropertyDescriptor | undefined,
): void {
	const setter = native?.set;
	if (!setter) return;
	const range = document.createRange();
	range.selectNodeContents(target);
	const fragment = nativeCreateContextualFragment.call(range, value);
	prepareTree(fragment);
	setter.call(target, '');
	nativeAppendChild.call(target, fragment);
	ensureBase();
}

function installInsertionHooks(): void {
	const prepare = (node: Node): void => {
		if (node instanceof Element || node instanceof DocumentFragment) prepareTree(node);
	};

	define(Node.prototype, 'appendChild', {
		writable: true,
		value: function <T extends Node>(this: Node, node: T): T {
			prepare(node);
			const result = nativeAppendChild.call(this, node) as T;
			ensureBase();
			return result;
		},
	});
	define(Node.prototype, 'insertBefore', {
		writable: true,
		value: function <T extends Node>(this: Node, node: T, child: Node | null): T {
			prepare(node);
			const result = nativeInsertBefore.call(this, node, child) as T;
			ensureBase();
			return result;
		},
	});
	define(Node.prototype, 'replaceChild', {
		writable: true,
		value: function <T extends Node>(this: Node, node: Node, child: T): T {
			prepare(node);
			const result = nativeReplaceChild.call(this, node, child) as T;
			ensureBase();
			return result;
		},
	});
	define(Node.prototype, 'removeChild', {
		writable: true,
		value: function <T extends Node>(this: Node, child: T): T {
			const base = child instanceof Element && tagName(child) === 'BASE';
			const result = nativeRemoveChild.call(this, child) as T;
			if (base) ensureBase();
			return result;
		},
	});
	define(Element.prototype, 'remove', {
		writable: true,
		value: function (this: Element): void {
			const base = tagName(this) === 'BASE';
			nativeElementRemove.call(this);
			if (base) ensureBase();
		},
	});
	define(Element.prototype, 'replaceWith', {
		writable: true,
		value: function (this: Element, ...nodes: (Node | string)[]): void {
			const base = tagName(this) === 'BASE';
			nativeReplaceWith.apply(this, nodes);
			if (base) ensureBase();
		},
	});
	define(Element.prototype, 'append', {
		writable: true,
		value: function (this: Element, ...nodes: (Node | string)[]): void {
			for (const node of nodes) if (node instanceof Node) prepare(node);
			nativeAppend.apply(this, nodes);
			ensureBase();
		},
	});
	define(Element.prototype, 'prepend', {
		writable: true,
		value: function (this: Element, ...nodes: (Node | string)[]): void {
			for (const node of nodes) if (node instanceof Node) prepare(node);
			nativePrepend.apply(this, nodes);
			ensureBase();
		},
	});
	define(Element.prototype, 'replaceChildren', {
		writable: true,
		value: function (this: Element, ...nodes: (Node | string)[]): void {
			for (const node of nodes) if (node instanceof Node) prepare(node);
			nativeReplaceChildren.apply(this, nodes);
			ensureBase();
		},
	});
	define(Element.prototype, 'insertAdjacentHTML', {
		writable: true,
		value: function (this: Element, position: InsertPosition, text: string): void {
			const lowered = String(position).toLowerCase();
			if (!['beforebegin', 'afterbegin', 'beforeend', 'afterend'].includes(lowered)) {
				return nativeInsertAdjacentHTML.call(this, position, text);
			}
			const parent = this.parentNode;
			const outside = lowered === 'beforebegin' || lowered === 'afterend';
			if (outside && !parent) {
				return nativeInsertAdjacentHTML.call(this, position, text);
			}
			const range = document.createRange();
			if (outside) range.selectNode(this);
			else range.selectNodeContents(this);
			const fragment = nativeCreateContextualFragment.call(range, text);
			prepareTree(fragment);
			if (lowered === 'beforebegin') nativeInsertBefore.call(parent as Node, fragment, this);
			else if (lowered === 'afterend') {
				nativeInsertBefore.call(parent as Node, fragment, this.nextSibling);
			} else if (lowered === 'afterbegin') {
				nativeInsertBefore.call(this, fragment, this.firstChild);
			} else {
				nativeAppendChild.call(this, fragment);
			}
			ensureBase();
		},
	});
	define(Element.prototype, 'insertAdjacentElement', {
		writable: true,
		value: function (
			this: Element,
			position: InsertPosition,
			element: Element,
		): Element | null {
			prepareTree(element);
			const result = nativeInsertAdjacentElement.call(this, position, element);
			ensureBase();
			return result;
		},
	});
	define(Range.prototype, 'createContextualFragment', {
		writable: true,
		value: function (this: Range, markup: string): DocumentFragment {
			const fragment = nativeCreateContextualFragment.call(this, markup);
			prepareTree(fragment);
			return fragment;
		},
	});

	const innerHTMLSet = nativeInnerHTML?.set;
	if (nativeInnerHTML?.get && innerHTMLSet) {
		define(Element.prototype, 'innerHTML', {
			enumerable: nativeInnerHTML.enumerable,
			get(this: Element) {
				return nativeInnerHTML.get?.call(this);
			},
			set(this: Element, value: string) {
				if (this instanceof HTMLTemplateElement) {
					const template = document.createElement('template');
					innerHTMLSet.call(template, String(value));
					prepareTree(template.content);
					innerHTMLSet.call(this, '');
					nativeAppendChild.call(this.content, template.content);
					ensureBase();
					return;
				}
				setHTML(this, String(value), nativeInnerHTML);
			},
		});
	}
	const outerHTMLSet = nativeOuterHTML?.set;
	if (nativeOuterHTML?.get && outerHTMLSet) {
		define(Element.prototype, 'outerHTML', {
			enumerable: nativeOuterHTML.enumerable,
			get(this: Element) {
				return nativeOuterHTML.get?.call(this);
			},
			set(this: Element, value: string) {
				if (tagName(this) === 'BASE') return;
				const parent = this.parentNode;
				if (!parent) return;
				const range = document.createRange();
				range.selectNode(this);
				const fragment = nativeCreateContextualFragment.call(range, String(value));
				prepareTree(fragment);
				nativeInsertBefore.call(parent, fragment, this);
				nativeRemoveChild.call(parent, this);
				ensureBase();
			},
		});
	}
	if (nativeShadowInnerHTML?.get && nativeShadowInnerHTML.set) {
		define(ShadowRoot.prototype, 'innerHTML', {
			enumerable: nativeShadowInnerHTML.enumerable,
			get(this: ShadowRoot) {
				return nativeShadowInnerHTML.get?.call(this);
			},
			set(this: ShadowRoot, value: string) {
				setHTML(this, String(value), nativeShadowInnerHTML);
			},
		});
	}
}

function patchProperty(prototype: object, name: string): void {
	const native = Object.getOwnPropertyDescriptor(prototype, name);
	if (!native?.set || !native.get) return;
	define(prototype, name, {
		enumerable: native.enumerable,
		get(this: Element) {
			const stored = nativeGet.call(this, `data-n-${name}`);
			if (stored === null) return native.get?.call(this);
			return name === 'srcset' ? stored : (resolveUrl(stored)?.href ?? stored);
		},
		set(this: Element, value: unknown) {
			load(this, name, String(value));
		},
	});
}

function installBlankFrames(): void {
	const native = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
	const windows = new WeakMap<Window, Window>();
	define(HTMLIFrameElement.prototype, 'contentWindow', {
		enumerable: true,
		get(this: HTMLIFrameElement) {
			const real = native?.get?.call(this) as Window | null;
			const source = nativeGet.call(this, 'src') ?? nativeGet.call(this, 'data-n-src');
			if (!real || this.hasAttribute('srcdoc') || (source && source !== 'about:blank')) {
				return real;
			}
			let standIn = windows.get(real);
			if (!standIn) {
				standIn = new Proxy(Object.create(null) as Window, {
					get(target, name) {
						if (name in target) return Reflect.get(target, name);
						if (name === 'postMessage') return real.postMessage.bind(real);
						if (name === 'parent' || name === 'top') return window;
						if (name === 'window' || name === 'self') return standIn;
						if (name === 'document') return null;
						return Reflect.get(window, name);
					},
				});
				windows.set(real, standIn);
			}
			return standIn;
		},
	});
}

export function installElements(): void {
	ensureBase();
	installBlankFrames();
	installInsertionHooks();
	patchStyleDeclarations();
	define(window, '__nImport', { value: importModule });
	installModules(config.modules);

	for (const [prototype, names] of [
		[HTMLImageElement.prototype, ['src', 'srcset']],
		[HTMLSourceElement.prototype, ['src', 'srcset']],
		[HTMLMediaElement.prototype, ['src']],
		[HTMLVideoElement.prototype, ['poster']],
		[HTMLTrackElement.prototype, ['src']],
		[HTMLInputElement.prototype, ['src']],
		[HTMLEmbedElement.prototype, ['src']],
		[HTMLScriptElement.prototype, ['src']],
		[HTMLLinkElement.prototype, ['href']],
		[HTMLIFrameElement.prototype, ['src']],
	] as const) {
		for (const name of names) patchProperty(prototype, name);
	}
	if (nativeLinkRel?.get && nativeLinkRel.set) {
		define(HTMLLinkElement.prototype, 'rel', {
			enumerable: nativeLinkRel.enumerable,
			get(this: HTMLLinkElement) {
				return nativeGet.call(this, 'data-n-rel') ?? nativeLinkRel.get?.call(this) ?? '';
			},
			set(this: HTMLLinkElement, value: string) {
				setLinkRel(this, String(value));
			},
		});
	}
	Element.prototype.setAttribute = function (name, value) {
		const key = String(name).toLowerCase();
		const text = String(value);
		const tag = tagName(this);
		if (key === 'rel' && this instanceof HTMLLinkElement) {
			setLinkRel(this, text);
		} else if (key === 'style' && hasRemoteCssUrl(text)) {
			applyCssValue(this, 'style', text, (rewritten) =>
				nativeSet.call(this, name, rewritten),
			);
		} else if (attributes[tag]?.includes(key)) {
			load(this, key, text);
		} else nativeSet.call(this, name, value);
	};
	Element.prototype.setAttributeNS = function (
		namespace: string | null,
		name: string,
		value: string,
	) {
		const key = String(name).toLowerCase();
		if (
			(namespace === xlinkNamespace || key === 'xlink:href' || key === 'href') &&
			['USE', 'IMAGE'].includes(tagName(this)) &&
			(namespace === xlinkNamespace || key === 'xlink:href')
		) {
			load(this, 'xlink:href', String(value));
			return;
		}
		nativeSetNS.call(this, namespace, name, value);
	};
	Element.prototype.getAttribute = function (name) {
		const key = String(name).toLowerCase();
		const tag = tagName(this);
		if (key === 'rel' && this instanceof HTMLLinkElement) {
			const stored = nativeGet.call(this, 'data-n-rel');
			if (stored !== null) return stored;
		}
		if (key === 'xlink:href' && attributes[tag]?.includes('xlink:href')) {
			const stored = nativeGet.call(this, storedName('xlink:href'));
			if (stored !== null) return stored;
			return nativeGetNS.call(this, xlinkNamespace, 'href');
		}
		if (attributes[tag]?.includes(key)) {
			const stored = nativeGet.call(this, storedName(key));
			if (stored !== null) return stored;
		}
		return nativeGet.call(this, name);
	};
	Element.prototype.getAttributeNS = function (namespace: string | null, name: string) {
		if (namespace === xlinkNamespace && name === 'href') {
			const stored = nativeGet.call(this, storedName('xlink:href'));
			if (stored !== null) return stored;
		}
		return nativeGetNS.call(this, namespace, name);
	};

	const NativeAudio = window.Audio;
	define(window, 'Audio', {
		writable: true,
		value: function (source?: string) {
			const audio = new NativeAudio();
			audio.preload = 'auto';
			if (source !== undefined) audio.src = source;
			return audio;
		},
	});

	new MutationObserver((records) => {
		for (const record of records) {
			if (record.type === 'childList') {
				record.addedNodes.forEach(visit);
				continue;
			}
			const target = record.target;
			if (
				record.type === 'characterData' &&
				target.parentElement instanceof HTMLStyleElement
			) {
				void loadStyleAssets(target.parentElement);
			} else if (record.type === 'attributes' && target instanceof Element) {
				if (target instanceof HTMLStyleElement) void loadStyleAssets(target);
				else if (
					target.tagName === 'LINK' &&
					target.getAttribute('rel')?.toLowerCase().includes('stylesheet')
				) {
					const stored = nativeGet.call(target, 'data-n-href');
					if (stored !== null) load(target, 'href', stored);
				}
			}
		}
	}).observe(document, {
		childList: true,
		subtree: true,
		characterData: true,
		attributes: true,
		attributeFilter: ['style', 'rel'],
	});
}
