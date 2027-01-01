import type { ModuleSources } from '../protocol';
import { call, define } from './bridge';

const channel = '__nuggetsWorker';

const prelude = `
const channel = '${channel}';
const pending = new Map();
const sources = new Map();
const blobs = new Map();
const early = [];
let sequence = 0;
let ready = false;

self.addEventListener('message', (event) => {
	const reply = event.data?.[channel];
	if (reply === undefined) {
		if (!ready) {
			event.stopImmediatePropagation();
			early.push(event);
		}
		return;
	}
	event.stopImmediatePropagation();
	const request = pending.get(reply);
	pending.delete(reply);
	if (event.data.error) request?.reject(new TypeError(event.data.error));
	else request?.resolve(event.data.modules);
});

function request(url, source) {
	const id = ++sequence;
	return new Promise((resolve, reject) => {
		pending.set(id, { resolve, reject });
		self.postMessage({ [channel]: id, url, source, known: [...sources.keys()] });
	});
}

function link(url, seen) {
	const existing = blobs.get(url);
	if (existing) return existing;
	let [code, type] = sources.get(url);
	seen.add(url);
	if (type === 'text/javascript') {
		for (const other of sources.keys()) {
			const literal = JSON.stringify(other);
			if (!seen.has(other) && code.includes(literal)) {
				const target = link(other, seen);
				code = code.replaceAll(literal, () => JSON.stringify(target));
			}
		}
	}
	seen.delete(url);
	const blob = URL.createObjectURL(new Blob([code], { type }));
	blobs.set(url, blob);
	return blob;
}

async function load(url, source) {
	if (!sources.has(url)) {
		for (const [key, value] of Object.entries(await request(url, source))) {
			sources.set(key, value);
		}
	}
	return link(url, new Set());
}

self.__nImport = async (specifier, base) => {
	const url = new URL(String(specifier), base).href;
	return import(await load(url));
};
`;

function bootstrap(entry: string, base: string, source: string | undefined): string {
	return `${prelude}
const base = ${JSON.stringify(base)};
const address = new URL(base);
self.__nl = address;
Object.defineProperty(Object.prototype, '__nloc', {
	configurable: true,
	get() {
		return this === self ? address : this.location;
	},
	set(value) {
		Object.defineProperty(this, 'location', {
			value,
			writable: true,
			enumerable: true,
			configurable: true,
		});
	},
});
try {
	await import(await load(${JSON.stringify(entry)}, ${JSON.stringify(source)}));
	ready = true;
	for (const event of early.splice(0)) {
		self.dispatchEvent(
			new MessageEvent('message', { data: event.data, ports: [...event.ports] }),
		);
	}
} catch (error) {
	setTimeout(() => {
		throw error;
	});
}
`;
}

export function createModuleWorker(
	NativeWorker: typeof Worker,
	url: URL,
	options: WorkerOptions,
): Worker {
	const inline = url.protocol === 'data:' || url.protocol === 'blob:';
	const base = inline ? document.baseURI : url.href;
	const entry = inline ? `${base.split('#')[0]}#n-worker` : url.href;
	const source = inline ? readSync(url) : undefined;
	const code = bootstrap(entry, base, source);
	const worker = new NativeWorker(
		`data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`,
		options,
	);
	worker.addEventListener('message', (event) => {
		const data = event.data as Record<string, unknown> | null;
		const id = data?.[channel];
		if (typeof id !== 'number') return;
		event.stopImmediatePropagation();
		void call('modules', {
			url: data?.url as string,
			known: data?.known as string[],
			source: data?.source as string | undefined,
		}).then(
			(modules: ModuleSources) => worker.postMessage({ [channel]: id, modules }),
			(error: Error) => worker.postMessage({ [channel]: id, error: error.message }),
		);
	});
	return worker;
}

function readSync(url: URL): string {
	if (url.protocol === 'data:') {
		const comma = url.href.indexOf(',');
		const body = url.href.slice(comma + 1);
		if (!url.href.slice(0, comma).endsWith(';base64')) return decodeURIComponent(body);
		const bytes = Uint8Array.from(atob(body), (character) => character.charCodeAt(0));
		return new TextDecoder().decode(bytes);
	}
	const source = blobSources.get(url.href);
	if (source === undefined) throw new DOMException('Unreadable worker.', 'SecurityError');
	return source;
}

const blobSources = new Map<string, string>();

export function installModuleWorkerSources(): void {
	const create = URL.createObjectURL.bind(URL);
	URL.createObjectURL = (value) => {
		const url = create(value);
		if (value instanceof Blob && /javascript/.test(value.type)) {
			void value.text().then((text) => blobSources.set(url, text));
		}
		return url;
	};
	const setAttribute = Element.prototype.setAttribute;
	const httpEquiv = Object.getOwnPropertyDescriptor(HTMLMetaElement.prototype, 'httpEquiv');
	const isPolicy = (value: unknown) => /^content-security-policy/i.test(String(value));
	define(HTMLMetaElement.prototype, 'httpEquiv', {
		get: httpEquiv?.get,
		set(this: HTMLMetaElement, value: string) {
			if (!isPolicy(value)) httpEquiv?.set?.call(this, value);
		},
	});
	HTMLMetaElement.prototype.setAttribute = function (name, value) {
		if (String(name).toLowerCase() === 'http-equiv' && isPolicy(value)) return;
		setAttribute.call(this, name, value);
	};
}
