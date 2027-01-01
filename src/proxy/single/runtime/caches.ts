import { define } from './bridge';

type Entry = { request: Request; response: Response };

class MemoryCache {
	private entries: Entry[] = [];

	async match(
		input: RequestInfo | URL,
		options?: CacheQueryOptions,
	): Promise<Response | undefined> {
		return this.find(input, options)[0]?.response.clone();
	}

	async matchAll(input?: RequestInfo | URL, options?: CacheQueryOptions): Promise<Response[]> {
		return this.find(input, options).map(({ response }) => response.clone());
	}

	async put(input: RequestInfo | URL, response: Response): Promise<void> {
		await this.delete(input);
		this.entries.push({ request: new Request(input), response: response.clone() });
	}

	async add(input: RequestInfo | URL): Promise<void> {
		const response = await fetch(input);
		if (!response.ok) throw new TypeError('Request failed.');
		await this.put(input, response);
	}

	async addAll(inputs: Iterable<RequestInfo | URL>): Promise<void> {
		await Promise.all([...inputs].map((input) => this.add(input)));
	}

	async delete(input: RequestInfo | URL, options?: CacheQueryOptions): Promise<boolean> {
		const found = new Set(this.find(input, options));
		this.entries = this.entries.filter((entry) => !found.has(entry));
		return found.size > 0;
	}

	async keys(input?: RequestInfo | URL, options?: CacheQueryOptions): Promise<Request[]> {
		return this.find(input, options).map(({ request }) => request);
	}

	private find(input?: RequestInfo | URL, options?: CacheQueryOptions): Entry[] {
		if (input === undefined) return [...this.entries];
		const strip = (address: string) =>
			options?.ignoreSearch ? address.split('?')[0] : address.split('#')[0];
		const wanted = strip(new Request(input).url);
		return this.entries.filter(({ request }) => strip(request.url) === wanted);
	}
}

export function installCaches(): void {
	const stores = new Map<string, MemoryCache>();
	const storage = {
		async open(name: string): Promise<MemoryCache> {
			const cache = stores.get(name) ?? new MemoryCache();
			stores.set(name, cache);
			return cache;
		},
		async has(name: string): Promise<boolean> {
			return stores.has(name);
		},
		async delete(name: string): Promise<boolean> {
			return stores.delete(name);
		},
		async keys(): Promise<string[]> {
			return [...stores.keys()];
		},
		async match(input: RequestInfo | URL, options?: CacheQueryOptions) {
			for (const cache of stores.values()) {
				const response = await cache.match(input, options);
				if (response) return response;
			}
			return undefined;
		},
	};
	define(window, 'caches', { get: () => storage });
}
