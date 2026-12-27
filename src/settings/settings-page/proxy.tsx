import { createSignal, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Card, FieldCopy, FieldRow } from '../../pages/ui';
import { applyWispServer } from '../../proxy/index.ts';
import { storage } from '../../shared/storage';
import {
	currentWispServer,
	defaultWispServer,
	normalizeWispServer,
	readCustomWispServer,
	wispServerKey,
	writeWispServer,
} from '../../proxy/wisp';
import { routes } from '../../pages/routes';
import { notify } from '../../shared/utils';

function serviceWorkerState(): string {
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
	let socket: WebSocket | undefined;
	let timer: number | undefined;

	function release() {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
		const current = socket;
		socket = undefined;
		if (current) {
			current.onopen = null;
			current.onerror = null;
			current.onclose = null;
			try {
				current.close();
			} catch {}
		}
	}

	function finish(message: string) {
		release();
		setTesting(false);
		setStatus(message);
	}

	function test() {
		if (socket) return;
		setTesting(true);
		setStatus('Testing connection…');
		let created: WebSocket;
		try {
			created = new WebSocket(currentWispServer());
		} catch {
			finish('Could not connect to the Wisp server.');
			return;
		}
		socket = created;
		created.onopen = () => finish('Connected to the Wisp server.');
		created.onerror = () => finish('Could not connect to the Wisp server.');
		created.onclose = () => {
			if (socket === created) finish('Could not connect to the Wisp server.');
		};
		timer = window.setTimeout(() => finish('Could not connect to the Wisp server.'), 5000);
	}

	onSettled(() => release);

	return (
		<div class="nuggets-page-field nuggets-page-proxy-connection">
			<FieldCopy label="Wisp connection" />
			<div class="nuggets-page-proxy-actions">
				<button
					type="button"
					class="nuggets-page-button"
					disabled={testing()}
					onClick={test}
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

function WispServerRow(props: { onChange: (endpoint: string) => void }): JSX.Element {
	let input!: HTMLInputElement;
	const [status, setStatus] = createSignal('');

	async function apply(
		value: string,
		successMessage: (endpoint: string) => string,
		toast: string,
	): Promise<void> {
		const previous = storage[wispServerKey];
		let endpoint: string;
		try {
			endpoint = normalizeWispServer(value);
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Enter a valid Wisp server URL.');
			return;
		}
		writeWispServer(value);
		try {
			await applyWispServer(endpoint);
		} catch (error) {
			if (previous === undefined) delete storage[wispServerKey];
			else storage[wispServerKey] = previous;
			setStatus(
				error instanceof Error ? error.message : 'Could not switch to this Wisp server.',
			);
			return;
		}
		input.value = readCustomWispServer() ?? '';
		props.onChange(endpoint);
		setStatus(successMessage(endpoint));
		notify(toast);
	}

	return (
		<div class="nuggets-page-field nuggets-page-proxy-wisp">
			<FieldCopy label="Wisp server" />
			<div class="nuggets-page-proxy-actions">
				<input
					ref={(element) => {
						input = element;
						element.value = readCustomWispServer() ?? '';
					}}
					type="text"
					aria-label="Wisp server URL"
					placeholder={defaultWispServer()}
					autocomplete="off"
					spellcheck="false"
				/>
				<button
					type="button"
					class="nuggets-page-button"
					aria-label="Save Wisp server"
					onClick={() =>
						void apply(
							input.value,
							(endpoint) => `Using ${endpoint}.`,
							'Wisp server updated',
						)
					}
				>
					Save Wisp server
				</button>
				<button
					type="button"
					class="nuggets-page-button"
					aria-label="Reset Wisp server"
					onClick={() =>
						void apply('', () => 'Using the default Wisp server.', 'Wisp server reset')
					}
				>
					Reset Wisp server
				</button>
			</div>
			<p class="nuggets-page-hint" role="status" aria-live="polite">
				{status()}
			</p>
		</div>
	);
}

export function ProxyCard(): JSX.Element {
	const origin = typeof location === 'undefined' ? '' : location.origin;
	const [endpoint, setEndpoint] = createSignal(
		typeof location === 'undefined' ? '/wisp/' : currentWispServer(),
	);
	return (
		<Card title={routes.settings.cards.proxy}>
			<FieldRow tag="div" label="Current origin" value={origin} />
			<FieldRow tag="div" label="Wisp endpoint" value={endpoint()} />
			<WispServerRow onChange={setEndpoint} />
			<FieldRow tag="div" label="Service worker" value={serviceWorkerState()} />
			<ProxyConnectionRow />
		</Card>
	);
}

export const proxyKeywords =
	'proxy network diagnostics connection wisp server url origin endpoint current origin wisp endpoint wisp server wisp connection service worker test connection';

export function proxyMatchesQuery(query: string): boolean {
	return (
		!query || `${routes.settings.cards.proxy} ${proxyKeywords}`.toLowerCase().includes(query)
	);
}
