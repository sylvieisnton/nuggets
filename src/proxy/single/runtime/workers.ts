import { call, define, isWeb, resolveUrl } from './bridge';
import { createModuleWorker, installModuleWorkerSources } from './module-workers';

const NativeWorker = window.Worker;

class ProxiedWorker extends EventTarget {
	onmessage: ((event: MessageEvent) => void) | null = null;
	onmessageerror: ((event: MessageEvent) => void) | null = null;
	onerror: ((event: Event) => void) | null = null;
	private worker: Worker | undefined;
	private terminated = false;
	private readonly queue: [unknown, Transferable[] | StructuredSerializeOptions][] = [];

	constructor(url: URL, options?: WorkerOptions) {
		super();
		void call('resource', { url: url.href, kind: 'script' }).then(
			({ body, type }) => {
				if (this.terminated) return;
				const source = URL.createObjectURL(new Blob([body], { type }));
				const worker = new NativeWorker(source, options);
				this.worker = worker;
				worker.onmessage = (event) =>
					this.emit(
						new MessageEvent('message', { data: event.data, ports: [...event.ports] }),
					);
				worker.onmessageerror = () => this.emit(new MessageEvent('messageerror'));
				worker.onerror = () => this.emit(new Event('error'));
				for (const [data, transfer] of this.queue.splice(0)) this.send(data, transfer);
			},
			() => this.emit(new Event('error')),
		);
	}

	postMessage(data: unknown, transfer: Transferable[] | StructuredSerializeOptions = []): void {
		if (this.worker) this.send(data, transfer);
		else this.queue.push([data, transfer]);
	}

	terminate(): void {
		this.terminated = true;
		this.worker?.terminate();
	}

	private send(data: unknown, transfer: Transferable[] | StructuredSerializeOptions): void {
		this.worker?.postMessage(data, Array.isArray(transfer) ? { transfer } : transfer);
	}

	private emit(event: Event): void {
		const handler = (this as unknown as Record<string, unknown>)[`on${event.type}`];
		if (typeof handler === 'function') handler.call(this, event);
		this.dispatchEvent(event);
	}
}

export function installWorkers(): void {
	installModuleWorkerSources();
	define(window, 'Worker', {
		writable: true,
		value: function (address: string | URL, options?: WorkerOptions) {
			const url = resolveUrl(address);
			if (options?.type === 'module' && url && /^(https?|data|blob):$/.test(url.protocol)) {
				return createModuleWorker(NativeWorker, url, options);
			}
			return isWeb(url)
				? new ProxiedWorker(url, options)
				: new NativeWorker(address, options);
		},
	});
}
