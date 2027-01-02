import { storage } from './storage';
import { storageKey } from './storage-key';

function nativeStorage(): Storage | undefined {
	try {
		return globalThis.localStorage;
	} catch {
		return undefined;
	}
}

export function readSetting(key: string): string | null {
	const native = nativeStorage();
	return native ? native.getItem(storageKey(key)) : (storage[key] ?? null);
}

export function writeSetting(key: string, value: string): void {
	const native = nativeStorage();
	if (native) native.setItem(storageKey(key), value);
	else storage[key] = value;
}
