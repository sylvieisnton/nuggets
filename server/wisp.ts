import type { IncomingMessage } from 'node:http';
import type { ProxyOptions } from 'vite';

export const loopback = '127.0.0.1';

export const sharedHost = process.env.NUGGETS_SHARED_HOST || undefined;

function isSameLocalOrigin(req: IncomingMessage): boolean {
	const { host, origin } = req.headers;
	const { localPort } = req.socket;
	return (
		localPort !== undefined &&
		(host === `${loopback}:${localPort}` || host === `localhost:${localPort}`) &&
		origin === `http://${host}`
	);
}

function isSharedOrigin(req: IncomingMessage, shared?: string): boolean {
	const { host, origin } = req.headers;
	return !!shared && host === shared && origin === `https://${shared}`;
}

export function wispProxy(socketPath: string, shared = sharedHost): Record<string, ProxyOptions> {
	return {
		'^/wisp/$': {
			target: { protocol: 'http:', host: loopback, port: 80, socketPath },
			ws: true,
			headers: { 'x-forwarded-for': loopback },
			rewrite: () => '/',
			bypass: (req, res) =>
				res || !(isSameLocalOrigin(req) || isSharedOrigin(req, shared)) ? false : undefined,
		},
	};
}
