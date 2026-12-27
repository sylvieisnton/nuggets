import { storage } from './storage';

function nativeStorage(): Storage | undefined {
	try {
		return globalThis.localStorage;
	} catch {
		return undefined;
	}
}

export function readSetting(key: string): string | null {
	const native = nativeStorage();
	return native ? native.getItem(key) : (storage[key] ?? null);
}

export function writeSetting(key: string, value: string): void {
	const native = nativeStorage();
	if (native) native.setItem(key, value);
	else storage[key] = value;
}
