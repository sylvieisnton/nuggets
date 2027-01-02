import { storageSalt } from './build-secrets';

const marker = storageSalt.slice(0, 3);

function mix(bytes: Uint8Array): Uint8Array {
	return bytes.map((byte, index) => byte ^ storageSalt.charCodeAt(index % storageSalt.length));
}

export function storageKey(name: string): string {
	if (!storageSalt) return name;
	const bytes = mix(new TextEncoder().encode(name));
	return marker + Array.from(bytes, (byte) => byte.toString(36).padStart(2, '0')).join('');
}

export function settingName(key: string): string | undefined {
	if (!storageSalt) return key;
	if (!key.startsWith(marker)) return undefined;
	const pairs = key.slice(marker.length).match(/../g) ?? [];
	const name = new TextDecoder().decode(
		mix(Uint8Array.from(pairs, (pair) => parseInt(pair, 36))),
	);
	return storageKey(name) === key ? name : undefined;
}
