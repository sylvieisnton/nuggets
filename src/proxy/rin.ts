import type { RinOptions } from '@sylvieisnton/rin-transport';
import { routes } from '../shared/routes';

export function rinRelayUrl(): string {
	const relay = typeof __NUGGETS_RELAY_URL__ === 'undefined' ? '' : __NUGGETS_RELAY_URL__;
	const url = new URL(relay || routes().relay, location.href);
	if (url.protocol === 'ws:' || url.protocol === 'wss:') return url.href;
	url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
	return url.href;
}

let options: Promise<RinOptions> | undefined;

async function loadOptions(): Promise<RinOptions> {
	const url = new URL(routes().relayConfig, location.href);
	if (typeof __NUGGETS_RELAY_URL__ !== 'undefined' && __NUGGETS_RELAY_URL__) {
		const relay = new URL(__NUGGETS_RELAY_URL__);
		relay.protocol = relay.protocol === 'wss:' ? 'https:' : relay.protocol;
		url.protocol = relay.protocol;
		url.host = relay.host;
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
