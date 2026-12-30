import type { RinOptions } from '@sylvieisnton/rin-transport';

export function rinRelayUrl(): string {
	const url = new URL('/rin/', location.href);
	url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
	return url.href;
}

let options: Promise<RinOptions> | undefined;

async function loadOptions(): Promise<RinOptions> {
	const response = await fetch('/rin/config', { cache: 'no-store' });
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
