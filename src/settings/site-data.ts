import { normalizeSiteOrigin, splitNamespacedName } from '../games/saves/names';
import { ensureController } from '../proxy/index/controller';

const propagateTimeoutMs = 2000;

type StoredCookie = {
	readonly name: string;
	readonly value: string;
	readonly domain: string;
	readonly path: string;
	readonly hostOnly?: boolean;
};

type OriginFilter = (origin: string) => boolean;

export function siteDomain(host: string): string {
	return host.toLowerCase().replace(/^www\./, '');
}

export function hostBelongsToSite(host: string, site: string): boolean {
	return host === site || host.endsWith(`.${site}`);
}

export function expiringCookies(dump: string, site: string): { url: string; cookie: string }[] {
	const records = Object.values(JSON.parse(dump) as Record<string, StoredCookie>);
	return records.flatMap((record) => {
		const domain = record.domain.replace(/^\./, '');
		const lower = domain.toLowerCase();
		const sentToSite =
			hostBelongsToSite(lower, site) || (!record.hostOnly && site.endsWith(`.${lower}`));
		if (!sentToSite) return [];
		const parts = [
			record.name ? `${record.name}=` : record.value,
			'Max-Age=0',
			`Path=${record.path}`,
			'Secure',
		];
		if (!record.hostOnly) parts.push(`Domain=${domain}`);
		return [{ url: `https://${domain}/`, cookie: parts.join('; ') }];
	});
}

async function clearCookies(site: string | undefined): Promise<void> {
	const controller = await ensureController();
	const jar = controller.cookieJar;
	const removals = site ? expiringCookies(jar.dump(), site) : [];
	if (site) {
		for (const removal of removals) jar.setCookies(removal.cookie, new URL(removal.url));
	} else {
		jar.clear();
	}
	await controller.persistCookies();
	await Promise.race([
		controller.propagateCookieSync(removals, { clear: !site }),
		new Promise<void>((resolve) => setTimeout(resolve, propagateTimeoutMs)),
	]);
}

export function clearWebStorage(area: Storage, matches: OriginFilter): void {
	const keys = Array.from({ length: area.length }, (_, index) => area.key(index));
	for (const key of keys) {
		const scoped = key === null ? undefined : splitNamespacedName(key);
		if (key !== null && scoped && matches(scoped.origin)) area.removeItem(key);
	}
}

async function clearDatabases(matches: OriginFilter): Promise<void> {
	if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return;
	const databases = await indexedDB.databases();
	await Promise.all(
		databases.map(({ name }) => {
			const scoped = name ? splitNamespacedName(name) : undefined;
			if (!name || !scoped || !matches(scoped.origin)) return undefined;
			return new Promise<void>((resolve, reject) => {
				const request = indexedDB.deleteDatabase(name);
				request.onsuccess = () => resolve();
				request.onerror = () => reject(request.error);
				request.onblocked = () => resolve();
			});
		}),
	);
}

async function clearCaches(matches: OriginFilter): Promise<void> {
	if (typeof caches === 'undefined') return;
	for (const name of await caches.keys()) {
		const scoped = splitNamespacedName(name);
		if (scoped && matches(scoped.origin)) await caches.delete(name);
	}
}

async function clearFiles(matches: OriginFilter): Promise<void> {
	if (typeof navigator.storage?.getDirectory !== 'function') return;
	const root = (await navigator.storage.getDirectory()) as FileSystemDirectoryHandle & {
		keys(): AsyncIterable<string>;
	};
	const names: string[] = [];
	for await (const name of root.keys()) names.push(name);
	for (const name of names) {
		let origin: string | undefined;
		try {
			origin = normalizeSiteOrigin(decodeURIComponent(name));
		} catch {
			continue;
		}
		if (origin && matches(origin)) await root.removeEntry(name, { recursive: true });
	}
}

export async function clearSiteData(host?: string): Promise<boolean> {
	const site = host === undefined ? undefined : siteDomain(host);
	if (site === '') return false;
	const matches: OriginFilter = (origin) =>
		site === undefined || hostBelongsToSite(new URL(origin).hostname, site);
	const results = await Promise.allSettled([
		clearCookies(site),
		(async () => clearWebStorage(localStorage, matches))(),
		(async () => clearWebStorage(sessionStorage, matches))(),
		clearDatabases(matches),
		clearCaches(matches),
		clearFiles(matches),
	]);
	return results.every((result) => result.status === 'fulfilled');
}
