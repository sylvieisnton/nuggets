import type { ChangeListener, ErrorListener, IconListener, ProxyFrame } from '../index/types';
import type { ProxyFrameOptions } from '../index/types';
import { navigationUrl } from '../url';
import { cookieJar, relayClient, relayFetch } from './network';
import { buildPage, type Page, type PageRequest, type StorageAreas } from './page';
import {
	channel,
	type FrameEvents,
	type FrameRequests,
	type SocketData,
	type SocketMessage,
} from './protocol';
import { emptyImportMap } from './imports';
import {
	loadInlineModule,
	loadModules,
	loadScript,
	loadStyle,
	type PageContext,
} from './resources';
import type { NavigationKind } from '../history';

type Handlers = {
	[Name in keyof FrameRequests]: (
		args: FrameRequests[Name]['args'],
	) => Promise<FrameRequests[Name]['reply']>;
};

type Socket = {
	send(data: SocketData): void;
	close(code: number, reason: string): void;
};

const storage: StorageAreas = { local: new Map(), session: new Map() };
const encoder = new TextEncoder();

export function createDocumentFrame({ onFrame, onNewTab }: ProxyFrameOptions): ProxyFrame {
	const element = document.createElement('iframe');
	element.title = 'Proxied page';
	element.setAttribute(
		'sandbox',
		'allow-scripts allow-forms allow-modals allow-pointer-lock allow-presentation allow-downloads',
	);
	element.allow = 'autoplay; fullscreen; gamepad; clipboard-write; focus-without-user-activation';
	const changes = new Set<ChangeListener>();
	const errors = new Set<ErrorListener>();
	const icons = new Set<IconListener>();
	const sockets = new Map<string, Socket>();
	let sequence = 0;
	let disposed = false;
	let listening = false;
	let address: string | undefined;
	let request: AbortController | undefined;
	let current: Page | undefined;
	let pending: Page | undefined;
	let title = '';

	const context = (): PageContext => ({
		referrer: current?.url ?? address ?? '',
		signal: request?.signal,
		imports: current?.imports ?? emptyImportMap(),
	});

	const notify = (url: string, kind: NavigationKind = 'navigate') => {
		for (const listener of changes) listener(url, title || undefined, kind);
	};

	const handlers: Handlers = {
		async fetch(args) {
			const referrer = current?.url;
			const response = await relayFetch(args.url, {
				method: args.method,
				headers: args.headers,
				body: args.body,
				destination: 'empty',
				referrer,
				credentials:
					args.credentials === 'include' ||
					(args.credentials !== 'omit' &&
						!!referrer &&
						new URL(args.url).origin === new URL(referrer).origin),
				signal: request?.signal,
			});
			const headers = [...response.headers].filter(([name]) => name !== 'set-cookie');
			return { ...response, headers };
		},
		async resource({ url, kind }) {
			if (kind === 'script') {
				const code = await loadScript(url, context());
				if (code === undefined) throw new Error('Could not load script.');
				return {
					body: encoder.encode(code).buffer,
					type: 'text/javascript;charset=utf-8',
				};
			}
			if (kind === 'style') {
				const css = await loadStyle(url, context());
				return { body: encoder.encode(css).buffer, type: 'text/css;charset=utf-8' };
			}
			const response = await relayFetch(url, {
				destination: 'image',
				referrer: current?.url,
				signal: request?.signal,
			});
			if (response.status >= 400) throw new Error(`HTTP ${response.status}`);
			return { body: response.body, type: response.headers.get('content-type') ?? '' };
		},
		modules: ({ url, known, source }) =>
			source === undefined
				? loadModules([url], context(), new Set(known))
				: loadInlineModule(url, source, context()),
		async document({ url, depth }) {
			if (depth > 3) throw new Error('Frames are nested too deeply.');
			const page = await buildPage({
				url,
				depth,
				referrer: current?.url,
				signal: request?.signal,
				storage,
			});
			return page.html;
		},
	};

	function sendSocket(target: Window, message: SocketMessage): void {
		target.postMessage({ [channel]: 'socket', message }, '*');
	}

	async function openSocket(
		target: Window,
		{ socket, url, protocols }: FrameEvents['socketOpen'],
	): Promise<void> {
		const queue: SocketData[] = [];
		let closed: [number, string] | undefined;
		const placeholder: Socket = {
			send: (data) => queue.push(data),
			close: (code, reason) => (closed = [code, reason]),
		};
		sockets.set(socket, placeholder);
		const transport = await relayClient();
		const remote = new URL(url);
		const headers: [string, string][] = [['user-agent', navigator.userAgent]];
		if (current) headers.push(['origin', new URL(current.url).origin]);
		const cookie = cookieJar.header(new URL(url.replace(/^ws/, 'http')));
		if (cookie) headers.push(['cookie', cookie]);
		const [send, close] = transport.connect(
			remote,
			protocols,
			headers,
			(protocol, extensions) => {
				sendSocket(target, { socket, type: 'open', protocol, extensions });
				for (const data of queue.splice(0)) send(data);
			},
			(data) => {
				void Promise.resolve(data instanceof Blob ? data.arrayBuffer() : data).then(
					(value) =>
						sendSocket(target, {
							socket,
							type: 'message',
							data: value as SocketData,
						}),
				);
			},
			(code, reason) => {
				sockets.delete(socket);
				sendSocket(target, { socket, type: 'close', code, reason });
			},
			() => sendSocket(target, { socket, type: 'error' }),
		);
		if (closed) close(...closed);
		else if (sockets.get(socket) === placeholder) {
			let open = false;
			sockets.set(socket, {
				send: (data) => (open ? send(data) : queue.push(data)),
				close,
			});
			queueMicrotask(() => (open = true));
		}
	}

	function handle(name: keyof FrameEvents, data: unknown, source: Window): void {
		const top = source === element.contentWindow;
		if (name === 'navigate') {
			const event = data as FrameEvents['navigate'];
			if (event.newTab) onNewTab?.(event.url);
			else navigate(event.url, event);
		} else if (name === 'url' && top && current) {
			const event = data as FrameEvents['url'];
			const url = new URL(event.url);
			if (url.origin !== new URL(current.url).origin) return;
			current = { ...current, url: url.href };
			address = url.href;
			notify(url.href, event.replace ? 'replace' : 'navigate');
		} else if (name === 'title' && top && current) {
			title = (data as FrameEvents['title']).title;
			notify(current.url, 'replace');
		} else if (name === 'storage' && current) {
			const event = data as FrameEvents['storage'];
			storage[event.area].set(new URL(current.url).origin, event.entries);
		} else if (name === 'cookie' && current) {
			cookieJar.set(new URL(current.url), (data as FrameEvents['cookie']).cookie, true);
		} else if (name === 'focus') {
			element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
			element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
		} else if (name === 'key') {
			element.dispatchEvent(
				new KeyboardEvent('keydown', {
					...(data as FrameEvents['key']),
					bubbles: true,
					cancelable: true,
				}),
			);
		} else if (name === 'socketOpen') {
			const event = data as FrameEvents['socketOpen'];
			void openSocket(source, event).catch(() => {
				sockets.delete(event.socket);
				sendSocket(source, { socket: event.socket, type: 'error' });
				sendSocket(source, { socket: event.socket, type: 'close', code: 1006, reason: '' });
			});
		} else if (name === 'socketSend') {
			const event = data as FrameEvents['socketSend'];
			sockets.get(event.socket)?.send(event.data);
		} else if (name === 'socketClose') {
			const event = data as FrameEvents['socketClose'];
			sockets.get(event.socket)?.close(event.code, event.reason);
		}
	}

	function owns(source: Window): boolean {
		const frame = element.contentWindow;
		for (let target = source, depth = 0; depth < 5; depth++) {
			if (target === frame) return true;
			if (target === target.parent) break;
			target = target.parent;
		}
		return false;
	}

	function receive(event: MessageEvent): void {
		const message = event.data as Record<string, unknown> | null;
		const name = message?.[channel];
		const source = event.source as Window | null;
		if (typeof name !== 'string' || !source || !element.contentWindow || !owns(source)) return;
		const id = message?.id;
		if (typeof id !== 'number') {
			handle(name as keyof FrameEvents, message?.data, source);
			return;
		}
		const handler = handlers[name as keyof FrameRequests] as
			((args: unknown) => Promise<unknown>) | undefined;
		if (!handler) return;
		void handler(message?.data).then(
			(data) => source.postMessage({ [channel]: 'reply', id, data }, '*'),
			(error: unknown) =>
				source.postMessage(
					{
						[channel]: 'reply',
						id,
						error: error instanceof Error ? error.message : String(error),
					},
					'*',
				),
		);
	}

	function closeSockets(): void {
		for (const socket of sockets.values()) socket.close(1000, '');
		sockets.clear();
	}

	function navigate(input: string, options: Partial<PageRequest> = {}): void {
		if (disposed) return;
		if (!listening) {
			window.addEventListener('message', receive);
			listening = true;
		}
		const turn = ++sequence;
		request?.abort();
		const controller = new AbortController();
		request = controller;
		address = input;
		pending = undefined;
		void Promise.resolve()
			.then(() =>
				buildPage({
					url: navigationUrl(input),
					method: options.method,
					body: options.body,
					contentType: options.contentType,
					referrer: current?.url,
					depth: 0,
					signal: controller.signal,
					storage,
				}),
			)
			.then((page) => {
				if (turn !== sequence) return;
				closeSockets();
				pending = page;
				current = page;
				element.srcdoc = page.html;
			})
			.catch((error: unknown) => {
				if (turn !== sequence) return;
				for (const listener of errors) {
					listener(
						`Could not load the proxied page: ${error instanceof Error ? error.message : String(error)}`,
					);
				}
			});
	}

	function loaded(): void {
		const win = element.contentWindow;
		if (!win || !pending) return;
		const page = pending;
		pending = undefined;
		address = page.url;
		title = page.title;
		try {
			onFrame?.(win);
		} catch {}
		for (const listener of icons) listener(page.icon || undefined, true);
		notify(page.url);
	}

	element.addEventListener('load', loaded);
	return {
		element,
		navigate: (input) => navigate(input),
		traverse: () => false,
		reload: () => {
			if (address) navigate(address);
		},
		onChange: (listener) => changes.add(listener),
		onError: (listener) => errors.add(listener),
		onIcon: (listener) => icons.add(listener),
		dispose: () => {
			disposed = true;
			sequence++;
			request?.abort();
			closeSockets();
			pending = undefined;
			current = undefined;
			changes.clear();
			errors.clear();
			icons.clear();
			window.removeEventListener('message', receive);
			element.removeEventListener('load', loaded);
			element.remove();
		},
	};
}
