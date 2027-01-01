import { config, define, isWeb, post, resolveUrl } from './bridge';

let current = new URL(config.url);
const declaredBase = config.base !== config.url;
const baseElement = document.querySelector('base');
let baseHref = config.base;

export function currentUrl(): URL {
	return current;
}

export function ensureBase(): void {
	if (!baseElement) return;
	if (baseElement.getAttribute('href') !== baseHref) {
		baseElement.setAttribute('href', baseHref);
	}
	if (!baseElement.isConnected) {
		const head = document.head ?? document.documentElement;
		if (head) head.prepend(baseElement);
	}
}

function commit(url: URL, replace: boolean): void {
	current = url;
	if (!declaredBase) {
		baseHref = url.href;
		baseElement?.setAttribute('href', url.href);
	}
	if (!config.depth) post('url', { url: url.href, replace });
}

export function go(value: unknown, newTab = false): void {
	const url = resolveUrl(value);
	if (!url) return;
	if (url.protocol === 'javascript:') {
		new Function(decodeURIComponent(url.href.slice('javascript:'.length)))();
		return;
	}
	if (!isWeb(url)) return;
	if (!newTab && url.hash && url.href.split('#')[0] === current.href.split('#')[0]) {
		commit(url, false);
		window.location.hash = url.hash;
		return;
	}
	if (config.depth && !newTab) {
		window.parent.postMessage({ __nFrameNavigate: url.href }, '*');
		return;
	}
	post('navigate', { url: url.href, newTab });
}

export const virtualLocation = {
	assign: (value: unknown) => go(value),
	replace: (value: unknown) => go(value),
	reload: () => go(current.href.split('#')[0]),
	toString: () => current.href,
	[Symbol.toPrimitive]: () => current.href,
	ancestorOrigins: { length: 0, contains: () => false, item: () => null },
};

const parts = [
	'href',
	'protocol',
	'host',
	'hostname',
	'port',
	'pathname',
	'search',
	'hash',
	'origin',
] as const;

for (const part of parts) {
	define(virtualLocation, part, {
		enumerable: true,
		get: () => current[part],
		set: (value: string) => {
			if (part === 'href') return go(value);
			if (part === 'origin') return;
			const url = new URL(current);
			url[part] = value;
			go(url.href);
		},
	});
}

type State = { __nUrl: string; __nState: unknown };

function wrapped(value: unknown): value is State {
	return typeof value === 'object' && value !== null && '__nUrl' in value;
}

export function installLocation(): void {
	const isGlobal = (value: unknown) => value === window || value === document;
	define(window, '__nl', { get: () => virtualLocation, set: go });
	define(Object.prototype, '__nloc', {
		get(this: { location?: unknown }) {
			return isGlobal(this) ? virtualLocation : this.location;
		},
		set(this: { location?: unknown }, value: unknown) {
			if (isGlobal(this)) go(value);
			else {
				Object.defineProperty(this, 'location', {
					value,
					writable: true,
					enumerable: true,
					configurable: true,
				});
			}
		},
	});
	for (const [alias, name] of [
		['__ntop', 'top'],
		['__nparent', 'parent'],
	] as const) {
		define(window, alias, {
			get: () => (config.depth ? window[name] : window),
			set: () => {},
		});
		define(Object.prototype, alias, {
			get(this: Record<string, unknown>) {
				return this[name];
			},
			set(this: Record<string, unknown>, value: unknown) {
				Object.defineProperty(this, name, {
					value,
					writable: true,
					enumerable: true,
					configurable: true,
				});
			},
		});
	}

	define(Document.prototype, 'URL', { get: () => current.href });
	define(Document.prototype, 'documentURI', { get: () => current.href });
	define(Document.prototype, 'baseURI', { get: () => baseHref });
	if (baseElement) {
		new MutationObserver(() => ensureBase()).observe(document, {
			childList: true,
			subtree: true,
		});
		new MutationObserver(() => {
			if (baseElement.getAttribute('href') !== baseHref) {
				baseElement.setAttribute('href', baseHref);
			}
		}).observe(baseElement, { attributes: true, attributeFilter: ['href'] });
		ensureBase();
	}
	define(Document.prototype, 'domain', { get: () => current.hostname, set: () => {} });
	define(window, 'origin', { get: () => current.origin });

	const stateDescriptor = Object.getOwnPropertyDescriptor(History.prototype, 'state');
	define(History.prototype, 'state', {
		get(this: History) {
			const value = stateDescriptor?.get?.call(this) as unknown;
			return wrapped(value) ? value.__nState : value;
		},
	});
	const popDescriptor = Object.getOwnPropertyDescriptor(PopStateEvent.prototype, 'state');
	define(PopStateEvent.prototype, 'state', {
		get(this: PopStateEvent) {
			const value = popDescriptor?.get?.call(this) as unknown;
			return wrapped(value) ? value.__nState : value;
		},
	});
	for (const method of ['pushState', 'replaceState'] as const) {
		const native = History.prototype[method];
		History.prototype[method] = function (state, title, value) {
			const url = value === undefined || value === null ? current : resolveUrl(value);
			if (!url || url.origin !== current.origin) {
				throw new DOMException('The URL is not same-origin.', 'SecurityError');
			}
			native.call(this, { __nUrl: url.href, __nState: state }, title);
			commit(url, method === 'replaceState');
		};
	}
	window.addEventListener('popstate', (event) => {
		const value = popDescriptor?.get?.call(event) as unknown;
		commit(new URL(wrapped(value) ? value.__nUrl : config.url), true);
	});

	const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
	navigation?.addEventListener('navigate', (event) => {
		const { cancelable, hashChange, navigationType, destination } = event as Event & {
			hashChange: boolean;
			navigationType: string;
			destination: { url: string; sameDocument: boolean };
		};
		if (!cancelable || hashChange || destination.sameDocument) return;
		if (navigationType === 'reload') {
			event.preventDefault();
			virtualLocation.reload();
		} else if (/^https?:/.test(destination.url)) {
			event.preventDefault();
			go(destination.url);
		}
	});
}
