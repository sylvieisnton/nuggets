import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Card, FieldCopy, FieldRow } from '../../pages/ui';
import { checkRinRelay, rinRelayUrl } from '../../proxy/rin';
import { routes } from '../../pages/routes';
import { routes as relayRoutes } from '../../shared/routes';

function serviceWorkerState(): string {
	if (typeof __NUGGETS_SINGLE__ !== 'undefined' && __NUGGETS_SINGLE__) {
		return 'Not used by the single-file build';
	}
	if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
		return 'Not available in this browser';
	}
	return navigator.serviceWorker.controller
		? 'Active and controlling this page'
		: 'Not controlling this page';
}

function ProxyConnectionRow(): JSX.Element {
	const [status, setStatus] = createSignal('');
	const [testing, setTesting] = createSignal(false);

	async function test() {
		if (testing()) return;
		setTesting(true);
		setStatus('Testing connection…');
		try {
			await checkRinRelay(5000);
			setStatus('Connected to the Rin relay.');
		} catch {
			setStatus('Could not connect to the Rin relay.');
		}
		setTesting(false);
	}

	return (
		<div class="nuggets-page-field nuggets-page-proxy-connection">
			<FieldCopy label="Proxy connection" />
			<div class="nuggets-page-proxy-actions">
				<button
					type="button"
					class="nuggets-page-button"
					disabled={testing()}
					onClick={() => void test()}
				>
					Test connection
				</button>
				<p class="nuggets-page-hint" role="status" aria-live="polite">
					{status()}
				</p>
			</div>
		</div>
	);
}

export function ProxyCard(): JSX.Element {
	const origin = typeof location === 'undefined' ? '' : location.origin;
	const relay = typeof location === 'undefined' ? relayRoutes().relay : rinRelayUrl();
	return (
		<Card title={routes.settings.cards.proxy}>
			<FieldRow tag="div" label="Current origin" value={origin} />
			<FieldRow tag="div" label="Rin relay" value={relay} />
			<FieldRow tag="div" label="Service worker" value={serviceWorkerState()} />
			<ProxyConnectionRow />
		</Card>
	);
}

export const proxyKeywords =
	'proxy network diagnostics connection proxy connection rin relay url origin endpoint current origin service worker test connection';

export function proxyMatchesQuery(query: string): boolean {
	return (
		!query || `${routes.settings.cards.proxy} ${proxyKeywords}`.toLowerCase().includes(query)
	);
}
