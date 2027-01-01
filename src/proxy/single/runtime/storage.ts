import { config, define, post } from './bridge';

function createStorage(area: 'local' | 'session'): Storage {
	const entries = new Map(Object.entries(config[area]));
	let queued = false;
	const save = () => {
		if (queued) return;
		queued = true;
		queueMicrotask(() => {
			queued = false;
			post('storage', { area, entries: Object.fromEntries(entries) });
		});
	};
	const api: Record<string, unknown> = {
		getItem: (key: string) => entries.get(String(key)) ?? null,
		setItem: (key: string, value: unknown) => {
			entries.set(String(key), String(value));
			save();
		},
		removeItem: (key: string) => {
			entries.delete(String(key));
			save();
		},
		clear: () => {
			entries.clear();
			save();
		},
		key: (index: number) => [...entries.keys()][index] ?? null,
	};
	return new Proxy(api, {
		get(target, name) {
			if (name === 'length') return entries.size;
			if (typeof name !== 'string' || Object.hasOwn(target, name)) {
				return target[name as string];
			}
			return entries.get(name);
		},
		set(target, name, value) {
			(target.setItem as (key: string, value: unknown) => void)(String(name), value);
			return true;
		},
		deleteProperty(target, name) {
			(target.removeItem as (key: string) => void)(String(name));
			return true;
		},
		has: (target, name) => Object.hasOwn(target, name) || entries.has(String(name)),
		ownKeys: () => [...entries.keys()],
		getOwnPropertyDescriptor: (_target, name) =>
			entries.has(String(name))
				? {
						value: entries.get(String(name)),
						writable: true,
						enumerable: true,
						configurable: true,
					}
				: undefined,
	}) as unknown as Storage;
}

export function installStorage(): void {
	const local = createStorage('local');
	const session = createStorage('session');
	define(window, 'localStorage', { get: () => local });
	define(window, 'sessionStorage', { get: () => session });

	const cookies = new Map<string, string>();
	const read = (pair: string) => {
		const separator = pair.indexOf('=');
		if (separator > 0) cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1));
	};
	config.cookies.split('; ').forEach(read);
	define(document, 'cookie', {
		get: () => [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
		set: (value: string) => {
			const [pair] = String(value).split(';');
			const expired =
				/max-age\s*=\s*(0|-\d+)/i.test(value) ||
				Date.parse(/expires\s*=\s*([^;]+)/i.exec(value)?.[1] ?? '') <= Date.now();
			if (expired) cookies.delete(pair.split('=')[0].trim());
			else read(pair);
			post('cookie', { cookie: String(value) });
		},
	});

	try {
		const storage = navigator.storage;
		if (storage) {
			const prototype = Object.getPrototypeOf(storage) as object;
			define(prototype, 'estimate', {
				writable: true,
				value: () => Promise.resolve({ quota: 0, usage: 0, usageDetails: {} }),
			});
			define(prototype, 'persist', {
				writable: true,
				value: () => Promise.resolve(false),
			});
			define(prototype, 'persisted', {
				writable: true,
				value: () => Promise.resolve(false),
			});
		}
	} catch {}

	const locks = {
		request: (
			name: string,
			optionsOrCallback?: LockOptions | ((lock: Lock) => unknown),
			maybeCallback?: (lock: Lock) => unknown,
		) => {
			const options =
				typeof optionsOrCallback === 'function' ? {} : (optionsOrCallback ?? {});
			const callback =
				typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback;
			const lock = { name: String(name), mode: options.mode ?? 'exclusive' } as Lock;
			return typeof callback === 'function'
				? Promise.resolve(callback(lock))
				: Promise.resolve(lock);
		},
		query: async () => ({ held: [], pending: [] }),
	};
	define(Navigator.prototype, 'locks', { get: () => locks });

	const cookieStore = {
		get: async (name: string) => {
			const value = cookies.get(String(name));
			return value === undefined ? null : { name: String(name), value };
		},
		getAll: async (name?: string) =>
			name === undefined
				? [...cookies].map(([key, value]) => ({ name: key, value }))
				: cookies.has(String(name))
					? [{ name: String(name), value: cookies.get(String(name)) }]
					: [],
		set: async (nameOrOptions: string | { name: string; value: string }, value?: string) => {
			const name =
				typeof nameOrOptions === 'string' ? nameOrOptions : String(nameOrOptions.name);
			const next =
				typeof nameOrOptions === 'string'
					? String(value ?? '')
					: String(nameOrOptions.value);
			cookies.set(name, next);
			post('cookie', { cookie: `${name}=${next}; path=/` });
		},
		delete: async (nameOrOptions: string | { name: string }) => {
			const name =
				typeof nameOrOptions === 'string' ? nameOrOptions : String(nameOrOptions.name);
			cookies.delete(name);
			post('cookie', { cookie: `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/` });
		},
		addEventListener: () => {},
		removeEventListener: () => {},
		dispatchEvent: () => true,
	};
	define(window, 'cookieStore', { get: () => cookieStore });

	const registration = {
		controller: null,
		ready: new Promise<never>(() => {}),
		register: () => Promise.reject(new DOMException('Unavailable.', 'SecurityError')),
		getRegistration: () => Promise.resolve(undefined),
		getRegistrations: () => Promise.resolve([]),
		addEventListener: () => {},
		removeEventListener: () => {},
		startMessages: () => {},
	};
	define(Navigator.prototype, 'serviceWorker', { get: () => registration });
}
