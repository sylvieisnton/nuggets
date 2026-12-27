import { storage } from '../shared/storage';

export const wispServerKey = 'wispServer';

type WispLocation = Pick<Location, 'href'>;

type WispStorage = Record<string, string>;

function resolveLocation(locationValue?: WispLocation): WispLocation {
	if (locationValue) return locationValue;
	if (typeof location !== 'undefined') return location;
	return { href: 'http://127.0.0.1/' };
}

export function defaultWispServer(locationValue?: WispLocation): string {
	const endpoint = new URL('/wisp/', resolveLocation(locationValue).href);
	endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
	return endpoint.href;
}

export function normalizeWispServer(input: unknown, locationValue?: WispLocation): string {
	if (typeof input !== 'string') throw new Error('Enter a Wisp server URL.');
	const value = input.trim();
	if (!value) return defaultWispServer(locationValue);
	if (/[\u0000-\u001f\u007f\s]/.test(value)) {
		throw new Error('Wisp server URL cannot contain spaces or control characters.');
	}
	let candidate: URL;
	try {
		if (value.startsWith('/')) {
			candidate = new URL(value, resolveLocation(locationValue).href);
		} else if (/^(?:ws|wss|http|https):\/\//i.test(value)) {
			candidate = new URL(value);
		} else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
			throw new Error('Wisp server URL must use ws:// or wss://.');
		} else {
			candidate = new URL(`wss://${value}`);
		}
	} catch (error) {
		if (
			error instanceof Error &&
			error.message === 'Wisp server URL must use ws:// or wss://.'
		) {
			throw error;
		}
		throw new Error('Enter a valid Wisp server URL.');
	}
	if (candidate.protocol === 'http:') candidate.protocol = 'ws:';
	else if (candidate.protocol === 'https:') candidate.protocol = 'wss:';
	if (candidate.protocol !== 'ws:' && candidate.protocol !== 'wss:') {
		throw new Error('Wisp server URL must use ws:// or wss://.');
	}
	if (!candidate.hostname) throw new Error('Enter a valid Wisp server URL.');
	if (candidate.username || candidate.password) {
		throw new Error('Wisp server URL cannot include a username or password.');
	}
	if (!candidate.pathname.endsWith('/')) candidate.pathname += '/';
	return candidate.href;
}

export function readCustomWispServer(
	store: WispStorage = storage,
	locationValue?: WispLocation,
): string | undefined {
	const raw = store[wispServerKey];
	if (typeof raw !== 'string' || !raw.trim()) return undefined;
	try {
		return normalizeWispServer(raw, locationValue);
	} catch {
		return undefined;
	}
}

export function readWispServer(store: WispStorage = storage, locationValue?: WispLocation): string {
	return readCustomWispServer(store, locationValue) ?? defaultWispServer(locationValue);
}

export function writeWispServer(
	input: string | undefined | null,
	store: WispStorage = storage,
	locationValue?: WispLocation,
): string {
	const value = normalizeWispServer(input ?? '', locationValue);
	if (!input || !input.trim() || value === defaultWispServer(locationValue)) {
		delete store[wispServerKey];
	} else {
		store[wispServerKey] = value;
	}
	return value;
}

export function currentWispServer(locationValue?: WispLocation): string {
	return readWispServer(storage, locationValue);
}
