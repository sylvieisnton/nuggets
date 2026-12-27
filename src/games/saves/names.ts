import { maxSaveKeyLength, maxSaveNameLength } from './types';

export function normalizeSiteOrigin(value: unknown): string | undefined {
	if (typeof value !== 'string' || !value || value.length > maxSaveNameLength) return undefined;
	if (value.includes('@')) return undefined;
	if (!/^https?:\/\//.test(value)) return undefined;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return undefined;
	}
	if (url.username !== '' || url.password !== '') return undefined;
	if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return undefined;
	if (url.origin !== value) return undefined;
	return url.origin;
}

export interface NamespacedName {
	origin: string;
	name: string;
}

export function splitNamespacedName(value: string): NamespacedName | undefined {
	const at = value.indexOf('@');
	if (at <= 0 || at >= value.length) return undefined;
	const origin = normalizeSiteOrigin(value.slice(0, at));
	if (!origin) return undefined;
	return { origin, name: value.slice(at + 1) };
}

export function namespacedLocalStorageKey(origin: string, key: string): string {
	const validOrigin = normalizeSiteOrigin(origin);
	if (!validOrigin || key.length > maxSaveKeyLength) {
		throw new Error('Invalid local storage key in save file.');
	}
	return `${validOrigin}@${key}`;
}

export function namespacedDatabaseName(origin: string, name: string): string {
	const validOrigin = normalizeSiteOrigin(origin);
	if (!validOrigin || name.length > maxSaveNameLength) {
		throw new Error('Invalid database name in save file.');
	}
	return `${validOrigin}@${name}`;
}

export function normalizeOriginList(origins: readonly string[]): string[] {
	const result: string[] = [];
	const seen = new Set<string>();
	for (const origin of origins) {
		const valid = normalizeSiteOrigin(origin);
		if (!valid) throw new Error(`Invalid site origin: ${String(origin)}.`);
		if (seen.has(valid)) continue;
		seen.add(valid);
		result.push(valid);
	}
	return result;
}
