import type { CatalogFetch } from './types';

export const catalogTimeoutMs = 20000;

type CatalogFetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

async function fetchCatalogText(
	url: string,
	init: RequestInit | undefined,
	fetchImpl: CatalogFetchImpl,
	timeoutMs: number,
): Promise<string> {
	const controller = new AbortController();
	let timeout: ReturnType<typeof setTimeout> | undefined;
	const expired = new Promise<never>((_, reject) => {
		timeout = setTimeout(() => {
			reject(new Error(`Catalog request timed out after ${timeoutMs}ms`));
			controller.abort();
		}, timeoutMs);
	});
	try {
		return await Promise.race([
			(async () => {
				const response = await fetchImpl(url, { ...init, signal: controller.signal });
				if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
				return await response.text();
			})(),
			expired,
		]);
	} finally {
		clearTimeout(timeout);
	}
}

export function createCatalogFetch(
	fallbacks: Record<string, string> = {},
	fetchImpl: CatalogFetchImpl = fetch,
	timeoutMs: number = catalogTimeoutMs,
): CatalogFetch {
	return async (input, init) => {
		try {
			return await fetchCatalogText(input, init, fetchImpl, timeoutMs);
		} catch (error) {
			const fallback = fallbacks[input];
			if (!fallback) throw error;
			return fetchCatalogText(fallback, init, fetchImpl, timeoutMs);
		}
	};
}
