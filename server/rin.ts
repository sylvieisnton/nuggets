import { createPrivateKey, createPublicKey, randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Agent } from 'node:https';
import { join } from 'node:path';
import type { Plugin, ProxyOptions } from 'vite';
import { isAllowedHost, isAllowedOrigin, loopback, sharedHost } from './origin.ts';
import { routeMap } from './route-map.ts';

export const rinPath = routeMap.relay;
export const rinConfigPath = routeMap.relayConfig;

const relayName = 'localhost';
const tokenLifetimeSeconds = 30 * 24 * 60 * 60;
const tokenReissueMs = 24 * 60 * 60 * 1000;
const allowedDestinations = ['tcp/*:1-24', 'tcp/*:26-464', 'tcp/*:466-586', 'tcp/*:588-65535'];

export function staticOrigins(value = Bun.env.NUGGETS_STATIC_ORIGINS ?? ''): ReadonlySet<string> {
	return new Set(
		value
			.split(',')
			.map((entry) => entry.trim())
			.filter(Boolean)
			.map((entry) => {
				if (entry === 'null') return entry;
				const url = new URL(entry);
				const local =
					url.protocol === 'http:' &&
					['localhost', loopback, '[::1]'].includes(url.hostname);
				if ((!local && url.protocol !== 'https:') || url.origin !== entry) {
					throw new Error(`Invalid static application origin: ${entry}`);
				}
				return url.origin;
			}),
	);
}

function allowedStaticOrigin(
	request: IncomingMessage,
	shared: string | undefined,
	origins: ReadonlySet<string>,
): string | undefined {
	const { origin } = request.headers;
	if (origin && origins.has(origin) && isAllowedHost(request, shared)) return origin;
}

export interface RinCredentials {
	readonly identityKey: string;
	readonly auth: {
		readonly token: string;
		readonly tokenKey: string;
		readonly signingKey: string;
	};
}

export interface RinSetup {
	readonly configFile: string;
	readonly certificate: string;
	readonly credentials: CredentialSource;
}

export type CredentialSource = () => Promise<RinCredentials>;

async function exists(path: string): Promise<boolean> {
	return stat(path).then(
		() => true,
		(error) => {
			if (error.code !== 'ENOENT') throw error;
			return false;
		},
	);
}

async function readKey(path: string): Promise<string> {
	if (!(await exists(path))) {
		await writeFile(path, randomBytes(32).toString('base64url'), { mode: 0o600, flag: 'wx' });
	}
	return (await readFile(path, 'utf8')).trim();
}

function publicKey(curve: 'ed25519' | 'x25519', secret: string): string {
	const identifier = curve === 'ed25519' ? '70' : '6e';
	const der = Buffer.concat([
		Buffer.from(`302e020100300506032b65${identifier}04220420`, 'hex'),
		Buffer.from(secret, 'base64url'),
	]);
	const key = createPublicKey(createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }));
	return key.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64url');
}

async function run(command: string[]): Promise<string> {
	const child = Bun.spawn(command, { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
	const [output, errors, code] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
		child.exited,
	]);
	if (code !== 0) throw new Error(`${command[0]} exited (${code}): ${errors.trim()}`);
	return output;
}

async function ensureCertificate(certificate: string, key: string): Promise<void> {
	if ((await exists(certificate)) && (await exists(key))) return;
	await rm(key, { force: true });
	await run([
		'openssl',
		'req',
		'-x509',
		'-newkey',
		'ec',
		'-pkeyopt',
		'ec_paramgen_curve:P-256',
		'-nodes',
		'-days',
		'3650',
		'-subj',
		`/CN=${relayName}`,
		'-addext',
		`subjectAltName=DNS:${relayName}`,
		'-keyout',
		key,
		'-out',
		certificate,
	]);
}

export async function prepareRin(binary: string, directory: string): Promise<RinSetup> {
	await mkdir(directory, { recursive: true, mode: 0o700 });
	const file = (name: string) => join(directory, name);
	const identity = await readKey(file('identity.key'));
	await readKey(file('token-signing.key'));
	const tokenSecret = await readKey(file('token.key'));
	const clientSecret = await readKey(file('client.key'));
	await ensureCertificate(file('tls.crt'), file('tls.key'));

	const configFile = file('relay.json');
	await writeFile(
		configFile,
		JSON.stringify({
			listen: `${loopback}:0`,
			audience: 'nuggets',
			identity_key_file: 'identity.key',
			token_signing_key_file: 'token-signing.key',
			token_key_file: 'token.key',
			server_name: relayName,
			certificate_file: 'tls.crt',
			private_key_file: 'tls.key',
			shaping: {
				padding: 'bounded',
				timing: 'none',
				quantum: 512,
				cover_interval_ms: 20_000,
				max_cover_rate: 256,
				cover_budget: 1024 * 1024,
			},
			discovery: {
				lifetime_seconds: 24 * 60 * 60,
				state_file: 'discovery.state',
				endpoints: { websocket: `wss://${relayName}/socket` },
				profiles: [{ id: 1, path: rinPath, subprotocol: 'binary' }],
			},
		}),
	);
	const grantFile = file('grant.json');
	await writeFile(
		grantFile,
		JSON.stringify({
			client_key: publicKey('ed25519', clientSecret),
			lifetime_seconds: tokenLifetimeSeconds,
			allow: allowedDestinations,
		}),
	);
	const issue = async (): Promise<RinCredentials> => ({
		identityKey: publicKey('ed25519', identity),
		auth: {
			token: (await run([binary, 'token', configFile, grantFile])).trim(),
			tokenKey: publicKey('x25519', tokenSecret),
			signingKey: clientSecret,
		},
	});

	return {
		configFile,
		certificate: await readFile(file('tls.crt'), 'utf8'),
		credentials: await refreshing(issue, tokenReissueMs),
	};
}

export async function refreshing<T>(
	issue: () => Promise<T>,
	maximumAge: number,
	now = Date.now,
): Promise<() => Promise<T>> {
	let issuedAt = now();
	let current = issue();
	await current;
	return () => {
		if (now() - issuedAt >= maximumAge) {
			issuedAt = now();
			current = issue();
			current.catch(() => {
				issuedAt = -Infinity;
			});
		}
		return current;
	};
}

export function rinProxy(
	port: number,
	certificate: string,
	shared = sharedHost,
	origins = staticOrigins(),
): Record<string, ProxyOptions> {
	const agent = new Agent({ ALPNProtocols: ['http/1.1'] });
	return {
		[`^${rinPath}$`]: {
			target: { protocol: 'https:', host: loopback, port, ca: certificate },
			ws: true,
			agent,
			headers: { host: relayName },
			configure: (proxy) => {
				proxy.on('proxyReqWs', (request) => request.removeHeader('origin'));
			},
			bypass: (req, res) =>
				res || (!isAllowedOrigin(req, shared) && !allowedStaticOrigin(req, shared, origins))
					? false
					: undefined,
		},
	};
}

export function rinConfigMiddleware(
	credentials: CredentialSource,
	shared = sharedHost,
	origins = staticOrigins(),
) {
	return (
		request: IncomingMessage,
		response: ServerResponse,
		next: (error?: unknown) => void,
	): void => {
		if (request.url?.split('?', 1)[0] !== rinConfigPath) {
			next();
			return;
		}
		const origin = allowedStaticOrigin(request, shared, origins);
		const sameOrigin =
			request.headers['sec-fetch-site'] === 'same-origin' &&
			(request.headers.origin === undefined || isAllowedOrigin(request, shared));
		if (
			request.method !== 'GET' ||
			!isAllowedHost(request, shared) ||
			(!origin && !sameOrigin)
		) {
			next();
			return;
		}
		response.removeHeader('access-control-allow-origin');
		response.setHeader('vary', 'Origin, Sec-Fetch-Site');
		response.setHeader('cache-control', 'no-store');
		void credentials().then((issued) => {
			response.setHeader('content-type', 'application/json');
			if (origin) response.setHeader('access-control-allow-origin', origin);
			else response.setHeader('cross-origin-resource-policy', 'same-origin');
			response.end(JSON.stringify(issued));
		}, next);
	};
}

export function rinPlugin(credentials: CredentialSource): Plugin {
	const middleware = rinConfigMiddleware(credentials);
	return {
		name: 'nuggets-rin',
		configureServer(server) {
			server.middlewares.use(middleware);
		},
		configurePreviewServer(server) {
			server.middlewares.use(middleware);
		},
	};
}
