import type { RinOptions } from '@sylvieisnton/rin-transport';
import { routes } from '../shared/routes';

function relayUrl(): URL | undefined {
	const relay = typeof __NUGGETS_RELAY_URL__ === 'undefined' ? '' : __NUGGETS_RELAY_URL__;
	if (!relay) return undefined;
	const url = new URL(relay);
	url.pathname = `${url.pathname}${routes().relay.slice(1)}`;
	return url;
}

export function rinRelayUrl(): string {
	const url = relayUrl() ?? new URL(routes().relay, location.href);
	if (url.protocol === 'ws:' || url.protocol === 'wss:') return url.href;
	url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
	return url.href;
}

let options: Promise<RinOptions> | undefined;

async function loadOptions(): Promise<RinOptions> {
	const relay = relayUrl();
	const url = relay ?? new URL(routes().relayConfig, location.href);
	if (relay) {
		url.protocol =
			relay.protocol === 'wss:'
				? 'https:'
				: relay.protocol === 'ws:'
					? 'http:'
					: relay.protocol;
		url.pathname = `${relay.pathname}${routes().relayConfig.slice(routes().relay.length)}`;
	}
	const response = await fetch(url, {
		cache: 'no-store',
		credentials: 'omit',
	});
	if (!response.ok) throw new Error(`The proxy relay is not available (${response.status}).`);
	const credentials = (await response.json()) as Omit<RinOptions, 'url'>;
	return { ...credentials, url: rinRelayUrl() };
}

export function rinOptions(): Promise<RinOptions> {
	options ??= loadOptions().catch((error: unknown) => {
		options = undefined;
		throw error;
	});
	return options;
}

export async function checkRinRelay(timeoutMs: number): Promise<void> {
	const [{ RinClient }, relay] = await Promise.all([
		import('@sylvieisnton/rin-transport'),
		rinOptions(),
	]);
	const client = new RinClient(relay);
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		await Promise.race([
			client.check(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new Error('timed out')), timeoutMs);
			}),
		]);
	} finally {
		clearTimeout(timer);
		client.close();
	}
}
