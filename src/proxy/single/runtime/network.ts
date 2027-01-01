import type { SocketData } from '../protocol';
import { call, define, isWeb, onSocket, post, resolveUrl } from './bridge';
import { currentUrl } from './location';

const nativeFetch = window.fetch.bind(window);
const nullBody = new Set([101, 103, 204, 205, 304]);

async function proxiedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
	const resolved =
		typeof input === 'string' || input instanceof URL ? resolveUrl(input) : undefined;
	const request = new Request(resolved ?? input, init);
	const url = new URL(request.url);
	if (!isWeb(url)) return nativeFetch(request);
	request.signal.throwIfAborted();
	const body =
		request.method === 'GET' || request.method === 'HEAD' ? null : await request.arrayBuffer();
	const aborted = new Promise<never>((_, reject) => {
		request.signal.addEventListener('abort', () => reject(request.signal.reason), {
			once: true,
		});
	});
	const reply = await Promise.race([
		aborted,
		call('fetch', {
			url: url.href,
			method: request.method,
			headers: [...request.headers],
			body,
			credentials: request.credentials,
		}).catch((error: Error) => {
			throw new TypeError(`Failed to fetch: ${error.message}`);
		}),
	]);
	const response = new Response(
		nullBody.has(reply.status) || request.method === 'HEAD' ? null : reply.body,
		{ status: reply.status, statusText: reply.statusText, headers: reply.headers },
	);
	define(response, 'url', { value: reply.url });
	define(response, 'redirected', { value: reply.url !== url.href });
	return response;
}

class Emitter extends EventTarget {
	protected emit(event: Event): void {
		const handler = (this as unknown as Record<string, unknown>)[`on${event.type}`];
		if (typeof handler === 'function') handler.call(this, event);
		this.dispatchEvent(event);
	}
}

class ProxiedRequest extends Emitter {
	static readonly UNSENT = 0;
	static readonly OPENED = 1;
	static readonly HEADERS_RECEIVED = 2;
	static readonly LOADING = 3;
	static readonly DONE = 4;
	readonly UNSENT = 0;
	readonly OPENED = 1;
	readonly HEADERS_RECEIVED = 2;
	readonly LOADING = 3;
	readonly DONE = 4;
	readonly upload = new EventTarget();
	readyState = 0;
	status = 0;
	statusText = '';
	responseURL = '';
	responseType: XMLHttpRequestResponseType = '';
	response: unknown = '';
	responseText = '';
	responseXML: Document | null = null;
	timeout = 0;
	withCredentials = false;
	private method = 'GET';
	private url = '';
	private headers = new Headers();
	private received = new Headers();
	private controller: AbortController | undefined;

	open(method: string, url: string | URL, async = true): void {
		if (!async) throw new DOMException('Synchronous requests are not supported.');
		this.controller?.abort();
		this.method = method;
		this.url = String(url);
		this.headers = new Headers();
		this.status = 0;
		this.response = '';
		this.responseText = '';
		this.state(1);
	}

	setRequestHeader(name: string, value: string): void {
		this.headers.append(name, value);
	}

	overrideMimeType(): void {}

	getResponseHeader(name: string): string | null {
		return this.received.get(name);
	}

	getAllResponseHeaders(): string {
		return [...this.received].map(([name, value]) => `${name}: ${value}\r\n`).join('');
	}

	abort(): void {
		if (!this.controller) return;
		this.controller.abort();
		this.controller = undefined;
		this.state(4);
		this.emit(new ProgressEvent('abort'));
		this.emit(new ProgressEvent('loadend'));
		this.readyState = 0;
	}

	send(body: XMLHttpRequestBodyInit | Document | null = null): void {
		const controller = new AbortController();
		this.controller = controller;
		const timer = this.timeout
			? setTimeout(() => controller.abort(new DOMException('', 'TimeoutError')), this.timeout)
			: undefined;
		this.emit(new ProgressEvent('loadstart'));
		void proxiedFetch(this.url, {
			method: this.method,
			headers: this.headers,
			body: /^(get|head)$/i.test(this.method) ? null : (body as BodyInit | null),
			credentials: this.withCredentials ? 'include' : 'same-origin',
			signal: controller.signal,
		})
			.then(async (response) => {
				const bytes = await response.arrayBuffer();
				if (this.controller !== controller) return;
				this.status = response.status;
				this.statusText = response.statusText;
				this.responseURL = response.url;
				this.received = response.headers;
				this.state(2);
				this.state(3);
				this.read(bytes);
				this.state(4);
				const progress = { loaded: bytes.byteLength, total: bytes.byteLength };
				this.emit(new ProgressEvent('progress', progress));
				this.emit(new ProgressEvent('load', progress));
				this.emit(new ProgressEvent('loadend', progress));
			})
			.catch(() => {
				if (this.controller !== controller) return;
				this.state(4);
				const timedOut = controller.signal.reason?.name === 'TimeoutError';
				this.emit(new ProgressEvent(timedOut ? 'timeout' : 'error'));
				this.emit(new ProgressEvent('loadend'));
			})
			.finally(() => clearTimeout(timer));
	}

	private read(bytes: ArrayBuffer): void {
		const type = this.received.get('content-type') ?? '';
		if (this.responseType === 'arraybuffer') this.response = bytes;
		else if (this.responseType === 'blob') this.response = new Blob([bytes], { type });
		else {
			const text = new TextDecoder().decode(bytes);
			if (this.responseType === 'json') {
				try {
					this.response = JSON.parse(text);
				} catch {
					this.response = null;
				}
			} else if (this.responseType === 'document') {
				const mime = type.includes('xml') ? 'application/xml' : 'text/html';
				this.response = this.responseXML = new DOMParser().parseFromString(text, mime);
			} else this.response = this.responseText = text;
		}
	}

	private state(value: number): void {
		this.readyState = value;
		this.emit(new Event('readystatechange'));
	}
}

class ProxiedSocket extends Emitter {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	static readonly CLOSING = 2;
	static readonly CLOSED = 3;
	readonly CONNECTING = 0;
	readonly OPEN = 1;
	readonly CLOSING = 2;
	readonly CLOSED = 3;
	readonly url: string;
	readyState = 0;
	protocol = '';
	extensions = '';
	bufferedAmount = 0;
	binaryType: BinaryType = 'blob';
	private readonly id = `${Date.now()}-${Math.random()}`;

	constructor(address: string | URL, protocols: string | string[] = []) {
		super();
		const url = resolveUrl(address);
		if (!url) throw new DOMException('Invalid address.', 'SyntaxError');
		url.protocol = url.protocol.replace(/^http/, 'ws');
		this.url = url.href;
		onSocket(this.id, (message) => {
			if (message.type === 'open') {
				this.readyState = 1;
				this.protocol = message.protocol;
				this.extensions = message.extensions;
				this.emit(new Event('open'));
			} else if (message.type === 'message') {
				const data =
					typeof message.data !== 'string' && this.binaryType === 'blob'
						? new Blob([message.data])
						: message.data;
				this.emit(new MessageEvent('message', { data, origin: url.origin }));
			} else if (message.type === 'close') {
				this.readyState = 3;
				this.emit(
					new CloseEvent('close', {
						code: message.code,
						reason: message.reason,
						wasClean: message.code === 1000,
					}),
				);
			} else this.emit(new Event('error'));
		});
		post('socketOpen', {
			socket: this.id,
			url: this.url,
			protocols: typeof protocols === 'string' ? [protocols] : protocols,
		});
	}

	send(data: string | ArrayBuffer | ArrayBufferView | Blob): void {
		if (this.readyState === 0) throw new DOMException('Still connecting.', 'InvalidStateError');
		const deliver = (value: SocketData) => post('socketSend', { socket: this.id, data: value });
		if (typeof data === 'string' || data instanceof ArrayBuffer) deliver(data);
		else if (data instanceof Blob) void data.arrayBuffer().then(deliver);
		else {
			const view = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
			deliver(view.slice().buffer);
		}
	}

	close(code = 1000, reason = ''): void {
		if (this.readyState >= 2) return;
		this.readyState = 2;
		post('socketClose', { socket: this.id, code, reason });
	}
}

export function installNetwork(): void {
	define(window, 'fetch', { value: proxiedFetch, writable: true });
	define(window, 'XMLHttpRequest', { value: ProxiedRequest, writable: true });
	define(window, 'WebSocket', { value: ProxiedSocket, writable: true });
	navigator.sendBeacon = (url, data) => {
		void proxiedFetch(url, {
			method: 'POST',
			body: data ?? null,
			credentials: 'include',
		}).catch(() => {});
		return true;
	};
	const nativePostMessage = window.postMessage.bind(window) as (
		message: unknown,
		target: string,
		transfer?: Transferable[],
	) => void;
	define(window, 'postMessage', {
		writable: true,
		value: (
			message: unknown,
			target?: string | WindowPostMessageOptions,
			transfer?: Transferable[],
		) => {
			const list = typeof target === 'object' ? target.transfer : transfer;
			nativePostMessage(message, '*', list);
		},
	});
	const origin = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'origin');
	define(MessageEvent.prototype, 'origin', {
		get(this: MessageEvent) {
			const value = origin?.get?.call(this) as string;
			return value === 'null' && this.source === window ? currentUrl().origin : value;
		},
	});
}
