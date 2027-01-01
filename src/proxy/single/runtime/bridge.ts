import {
	channel,
	type FrameEvents,
	type FrameRequests,
	type RuntimeConfig,
	type SocketMessage,
} from '../protocol';

export const config = (window as unknown as { __nConfig: RuntimeConfig }).__nConfig;

let host: Window = window;
for (let depth = 0; depth <= config.depth; depth++) host = host.parent;

type Pending = { resolve(value: unknown): void; reject(error: Error): void };

const pending = new Map<number, Pending>();
let sequence = 0;
const socketListeners = new Map<string, (message: SocketMessage) => void>();

export function post<Name extends keyof FrameEvents>(name: Name, data: FrameEvents[Name]): void {
	host.postMessage({ [channel]: name, data }, '*');
}

export function call<Name extends keyof FrameRequests>(
	name: Name,
	data: FrameRequests[Name]['args'],
): Promise<FrameRequests[Name]['reply']> {
	const id = ++sequence;
	return new Promise((resolve, reject) => {
		pending.set(id, { resolve: resolve as Pending['resolve'], reject });
		host.postMessage({ [channel]: name, id, data }, '*');
	});
}

export function onSocket(socket: string, listener: (message: SocketMessage) => void): void {
	socketListeners.set(socket, listener);
}

window.addEventListener(
	'message',
	(event) => {
		const message = event.data as Record<string, unknown> | null;
		const name = message?.[channel];
		if (typeof name !== 'string') return;
		event.stopImmediatePropagation();
		if (event.source !== host) return;
		if (name === 'socket') {
			const socket = message?.message as SocketMessage;
			socketListeners.get(socket.socket)?.(socket);
			if (socket.type === 'close') socketListeners.delete(socket.socket);
			return;
		}
		const request = pending.get(message?.id as number);
		if (!request) return;
		pending.delete(message?.id as number);
		if (typeof message?.error === 'string') request.reject(new Error(message.error));
		else request.resolve(message?.data);
	},
	true,
);

export function resolveUrl(value: unknown, base = document.baseURI): URL | undefined {
	try {
		return new URL(String(value).trim(), base);
	} catch {
		return undefined;
	}
}

export function isWeb(url: URL | undefined): url is URL {
	return url?.protocol === 'http:' || url?.protocol === 'https:';
}

export function define(target: object, name: string, descriptor: PropertyDescriptor): void {
	try {
		Object.defineProperty(target, name, { configurable: true, ...descriptor });
	} catch {}
}
