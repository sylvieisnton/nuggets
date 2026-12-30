import type { IncomingMessage } from 'node:http';
import type { ProxyOptions } from 'vite';

export const loopback = '127.0.0.1';

export const sharedHost = process.env.NUGGETS_SHARED_HOST || undefined;

function isLocalHost(req: IncomingMessage): boolean {
	const { host } = req.headers;
	const { localPort } = req.socket;
	return (
		localPort !== undefined &&
		(host === `${loopback}:${localPort}` || host === `localhost:${localPort}`)
	);
}

export function isAllowedHost(req: IncomingMessage, shared?: string): boolean {
	return isLocalHost(req) || (!!shared && req.headers.host === shared);
}

export function isAllowedOrigin(req: IncomingMessage, shared?: string): boolean {
	const { host, origin } = req.headers;
	if (isLocalHost(req) && origin === `http://${host}`) return true;
	return !!shared && host === shared && origin === `https://${shared}`;
}
