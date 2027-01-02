import { rin, type RinPluginOptions } from '@sylvieisnton/rin/vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { isAllowedHost, sharedHost } from './origin.ts';
import { routeMap } from './route-map.ts';

const tokenLifetimeSeconds = 24 * 60 * 60;
const allowedDestinations = [
	'tcp/*:1-21',
	'tcp/*:23-24',
	'tcp/*:26-464',
	'tcp/*:466-586',
	'tcp/*:588-65535',
];

export function rinDirectory(mode: string): string {
	const cache = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
	return process.env.NUGGETS_RIN_DIR ?? join(cache, 'nuggets', 'rin', mode);
}

export function rinCorsMiddleware(shared?: string) {
	return (request: IncomingMessage, response: ServerResponse, next: () => void): void => {
		if (
			request.url?.split('?', 1)[0] === routeMap.relayConfig &&
			isAllowedHost(request, shared ?? sharedHost())
		) {
			response.setHeader('access-control-allow-origin', '*');
			response.setHeader('vary', 'Origin');
		}
		next();
	};
}

export function rinOptions(directory: string, shared?: string): RinPluginOptions {
	return {
		directory,
		path: routeMap.relay,
		credentialsPath: routeMap.relayConfig,
		authorize: (request) => isAllowedHost(request, shared ?? sharedHost()),
		allow: allowedDestinations,
		lifetimeSeconds: tokenLifetimeSeconds,
		audience: 'nuggets',
		shaping: {
			padding: 'bounded',
			timing: 'none',
			quantum: 512,
			coverIntervalMs: 20_000,
			maxCoverRate: 256,
			coverBudget: 1024 * 1024,
		},
		discovery: {
			endpoints: { websocket: 'wss://localhost/socket' },
			profiles: [{ id: 1, path: routeMap.relay, subprotocol: 'binary' }],
		},
	};
}

export function rinPlugins(options: RinPluginOptions): Plugin[] {
	const middleware = rinCorsMiddleware();
	let requestExit: ((code: number) => void) | undefined;
	let cleanup: (() => void) | undefined;
	const configure = (server: ViteDevServer | PreviewServer) => {
		server.middlewares.use(middleware);
		if (!server.httpServer) return;

		let exitCode: number | undefined;
		let exit: ((code: number) => void) | undefined;
		requestExit = (code) => {
			if (exitCode !== undefined) return;
			exitCode = code;
			exit?.(code);
		};
		const interrupt = () => requestExit?.(0);
		process.on('SIGINT', interrupt);
		process.on('SIGHUP', interrupt);
		cleanup = () => {
			if (exitCode !== undefined) return;
			process.off('SIGINT', interrupt);
			process.off('SIGHUP', interrupt);
		};

		return () => {
			exit = (code) => {
				void server.close().then(
					() => process.exit(code),
					(error: unknown) => {
						server.config.logger.error(`[rin] shutdown failed: ${String(error)}`);
						process.exit(1);
					},
				);
			};
			if (exitCode !== undefined) exit(exitCode);
		};
	};
	return [
		{
			name: 'nuggets-rin',
			configureServer: configure,
			configurePreviewServer: configure,
			closeServer: () => cleanup?.(),
			closePreviewServer: () => cleanup?.(),
		},
		rin({
			...options,
			log: (line, stream) => (stream === 'stdout' ? console.log : console.error)(line),
			onExit: () => requestExit?.(1),
		}),
	];
}
