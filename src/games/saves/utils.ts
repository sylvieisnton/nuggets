import type { SaveStorage } from './types';

export function abortError(): Error {
	return new DOMException('The restore was cancelled.', 'AbortError');
}

export function defineOwn<T>(target: Record<string, T>, key: string, value: T): void {
	Object.defineProperty(target, key, {
		value,
		enumerable: true,
		writable: true,
		configurable: true,
	});
}

export function textByteLength(text: string): number {
	return new TextEncoder().encode(text).length;
}

export function readStorageEntries(storage: SaveStorage): { key: string; value: string }[] {
	const entries: { key: string; value: string }[] = [];
	const length = storage.length;
	for (let index = 0; index < length; index++) {
		const key = storage.key(index);
		if (key === null) continue;
		const value = storage.getItem(key);
		if (value === null) continue;
		entries.push({ key, value });
	}
	return entries;
}

export function keyPathsEqual(
	first: string | string[] | null,
	second: string | string[] | null,
): boolean {
	if (first === second) return true;
	if (Array.isArray(first) && Array.isArray(second)) {
		return (
			first.length === second.length && first.every((part, index) => part === second[index])
		);
	}
	return false;
}
