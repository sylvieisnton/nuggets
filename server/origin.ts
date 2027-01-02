import type { IncomingMessage } from 'node:http';
import { loadEnv } from 'vite';

export const loopback = '127.0.0.1';

let configuredSharedHost: string | undefined;

export function sharedHost(): string | undefined {
	if (configuredSharedHost !== undefined) return configuredSharedHost || undefined;
	const value =
		process.env.NUGGETS_SHARED_HOST ||
		loadEnv('', process.cwd(), 'NUGGETS_').NUGGETS_SHARED_HOST;
	configuredSharedHost = value?.trim() || '';
	return configuredSharedHost || undefined;
}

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
