import { fileURLToPath } from 'node:url';
import { createServer, preview, type PreviewServer, type ViteDevServer } from 'vite';
import { prepareRin, rinPlugin, rinProxy } from './rin.ts';

type Relay = Bun.Subprocess<'ignore', 'pipe', 'inherit'>;

const startupTimeout = 5000;

function listeningPort(output: ReadableStream<Uint8Array>): Promise<number> {
	return new Promise((resolve, reject) => {
		void (async () => {
			const decoder = new TextDecoder();
			let text = '';
			let found = false;
			const reader = output.getReader();
			for (let read = await reader.read(); !read.done; read = await reader.read()) {
				const chunk = read.value;
				process.stdout.write(chunk);
				if (found) continue;
				text += decoder.decode(chunk, { stream: true });
				const match = /^listening on \S+:(\d+)$/m.exec(text);
				if (!match) continue;
				found = true;
				resolve(Number(match[1]));
			}
			reject(new Error('the relay closed its output without listening'));
		})().catch(reject);
	});
}

async function ready(
	binary: string,
	port: Promise<number>,
	exited: Promise<string>,
	stopping: () => boolean,
): Promise<number | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<string>((resolve) => {
		timer = setTimeout(() => resolve('did not start listening'), startupTimeout);
	});
	const result = await Promise.race([port, exited, timeout])
		.catch(() => exited)
		.finally(() => clearTimeout(timer));
	if (stopping()) return;
	if (typeof result === 'string') throw new Error(`${binary}: ${result}`);
	return result;
}

async function serve() {
	const binary = Bun.env.RIN_SERVER_BIN ?? 'rin-server';
	const mode = Bun.argv.includes('--preview') ? 'preview' : 'dev';
	const directory =
		Bun.env.NUGGETS_RIN_DIR ?? fileURLToPath(new URL(`../.cache/rin/${mode}`, import.meta.url));
	let child: Relay | undefined;
	let server: ViteDevServer | PreviewServer | undefined;
	let stopping = false;
	const stop = () => {
		if (stopping) return;
		stopping = true;
		child?.kill();
	};
	const cleanExit = () => {
		if (child?.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
	};
	const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
	for (const signal of signals) process.on(signal, stop);
	process.once('exit', cleanExit);

	try {
		const setup = await prepareRin(binary, directory);
		if (stopping) return;
		const relay: Relay = Bun.spawn([binary, 'run', setup.configFile], {
			stdin: 'ignore',
			stdout: 'pipe',
			stderr: 'inherit',
		});
		child = relay;
		const exited = relay.exited.then((code) => `exited (${relay.signalCode ?? code})`);

		const port = await ready(binary, listeningPort(relay.stdout), exited, () => stopping);
		if (port === undefined) return;
		const plugins = [rinPlugin(setup.credentials)];
		const proxy = rinProxy(port, setup.certificate);
		if (mode === 'preview') {
			server = await preview({ plugins, preview: { proxy } });
		} else {
			server = await createServer({ plugins, server: { proxy } });
			await server.listen();
		}
		server.printUrls();
		const status = await exited;
		if (!stopping) throw new Error(`${binary}: ${status}`);
	} finally {
		stop();
		await child?.exited;
		await server?.close();
		process.off('exit', cleanExit);
		for (const signal of signals) process.off(signal, stop);
	}
}

try {
	await serve();
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
