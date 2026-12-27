import { bytesToBase64 } from './binary';
import { maxSaveNameLength, type SaveIndexFile } from './types';

export function isValidIdbKey(value: unknown, depth = 0): boolean {
	if (depth > 10) return false;
	if (typeof value === 'string') return true;
	if (typeof value === 'number') return !Number.isNaN(value);
	if (value instanceof Date) return !Number.isNaN(value.getTime());
	if (value instanceof ArrayBuffer) return true;
	if (ArrayBuffer.isView(value)) return true;
	if (Array.isArray(value)) return value.every((item) => isValidIdbKey(item, depth + 1));
	return false;
}

function keyPathValue(value: unknown, path: string): { found: boolean; value?: unknown } {
	if (path === '') return { found: true, value };
	let current: unknown = value;
	for (const part of path.split('.')) {
		if (!part || current === null || current === undefined) return { found: false };
		if (typeof current === 'string') {
			if (part !== 'length') return { found: false };
			current = current.length;
			continue;
		}
		if (typeof current !== 'object') return { found: false };
		if (!Object.hasOwn(current, part)) return { found: false };
		current = (current as Record<string, unknown>)[part];
	}
	return { found: true, value: current };
}

export function idbKeySignature(value: unknown): string {
	if (typeof value === 'string') return `s${value.length}:${value}`;
	if (typeof value === 'number') return `n:${Object.is(value, -0) ? 0 : value}`;
	if (value instanceof Date) return `d:${value.getTime()}`;
	if (value instanceof ArrayBuffer) return `b:${bytesToBase64(new Uint8Array(value))}`;
	if (ArrayBuffer.isView(value)) {
		return `b:${bytesToBase64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))}`;
	}
	if (Array.isArray(value)) return `a:[${value.map(idbKeySignature).join(',')}]`;
	throw new Error('Save file contains an invalid database key.');
}

export function inlineKeyValue(value: unknown, keyPath: string | string[]): unknown {
	const paths = Array.isArray(keyPath) ? keyPath : [keyPath];
	const resolved: unknown[] = [];
	for (const path of paths) {
		const result = keyPathValue(value, path);
		if (!result.found || result.value === undefined) {
			throw new Error('Save file contains a database record without its key.');
		}
		if (!isValidIdbKey(result.value)) {
			throw new Error('Save file contains an invalid database key.');
		}
		resolved.push(result.value);
	}
	return Array.isArray(keyPath) ? resolved : resolved[0];
}

export function indexKeySignatures(value: unknown, index: SaveIndexFile): string[] {
	const compound = Array.isArray(index.keyPath);
	const paths = compound ? (index.keyPath as string[]) : [index.keyPath as string];
	const resolved: unknown[] = [];
	for (const path of paths) {
		const result = keyPathValue(value, path);
		if (!result.found || result.value === undefined) return [];
		resolved.push(result.value);
	}
	if (index.multiEntry) {
		const raw = resolved[0];
		if (!Array.isArray(raw)) return isValidIdbKey(raw) ? [idbKeySignature(raw)] : [];
		const signatures = new Set<string>();
		for (const item of raw) {
			if (isValidIdbKey(item)) signatures.add(idbKeySignature(item));
		}
		return [...signatures];
	}
	const key = compound ? resolved : resolved[0];
	if (!isValidIdbKey(key)) return [];
	return [idbKeySignature(key)];
}

export function validateName(value: unknown, kind: string): string {
	if (typeof value !== 'string' || value.length > maxSaveNameLength) {
		throw new Error(`Save file contains an invalid ${kind} name.`);
	}
	return value;
}

function isValidKeyPath(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value.length <= maxSaveNameLength &&
		(value.length === 0 || /^[^\s.]+(?:\.[^\s.]+)*$/.test(value))
	);
}

export function validateKeyPath(value: unknown, allowNull: boolean): string | string[] | null {
	if (value === null || value === undefined) {
		if (allowNull) return null;
		throw new Error('Save file contains an invalid key path.');
	}
	if (typeof value === 'string') {
		if (!isValidKeyPath(value)) {
			throw new Error('Save file contains an invalid key path.');
		}
		return value;
	}
	if (Array.isArray(value)) {
		if (value.length === 0 || value.length > 100) {
			throw new Error('Save file contains an invalid key path.');
		}
		const paths: string[] = [];
		for (const item of value) {
			if (!isValidKeyPath(item)) {
				throw new Error('Save file contains an invalid key path.');
			}
			paths.push(item);
		}
		return paths;
	}
	throw new Error('Save file contains an invalid key path.');
}
