import { rmSync } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, preview, type PreviewServer, type ViteDevServer } from 'vite';
import { loopback, wispProxy } from './wisp.ts';

async function serve() {
	const directory = await mkdtemp(join(tmpdir(), 'nuggets-'));
	const socketPath = join(directory, 'wisp.sock');
	const binary = Bun.env.FINALWISP_BIN ?? 'finalwisp';
	let child: Bun.Subprocess<'ignore', 'inherit', 'inherit'> | undefined;
	let server: ViteDevServer | PreviewServer | undefined;
	let stopping = false;
	const stop = () => {
		if (stopping) return;
		stopping = true;
		child?.kill();
	};
	const cleanExit = () => {
		if (child?.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
		rmSync(directory, { recursive: true, force: true });
	};
	const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
	for (const signal of signals) process.on(signal, stop);
	process.once('exit', cleanExit);

	try {
		const finalwisp = Bun.spawn(
			[
				binary,
				'--host',
				loopback,
				'--port',
				Bun.env.FINALWISP_PORT ?? '6001',
				'--listen-unix',
				socketPath,
				'--unix-mode',
				'600',
				'--proxy-protocol',
				'tcp',
				'--proxy-protocol-from',
				'192.0.2.1/32',
				'--block-smtp',
				'--drain-timeout',
				'0',
			],
			{ stdin: 'ignore', stdout: 'inherit', stderr: 'inherit' },
		);
		child = finalwisp;
		const exited = finalwisp.exited.then((code) => `exited (${finalwisp.signalCode ?? code})`);

		const deadline = Date.now() + 5000;
		let socketReady = false;
		while (Date.now() < deadline && !socketReady) {
			const status = await Promise.race([exited, Bun.sleep(25)]);
			if (stopping) return;
			if (status) throw new Error(`${binary}: ${status}`);
			const info = await stat(socketPath).catch((error) => {
				if (error.code !== 'ENOENT') throw error;
			});
			socketReady = info?.isSocket() ?? false;
		}
		if (!socketReady) throw new Error(`${binary} did not create its Wisp socket`);

		const proxy = wispProxy(socketPath);
		if (Bun.argv.includes('--preview')) {
			server = await preview({ preview: { proxy } });
		} else {
			server = await createServer({ server: { proxy } });
			await server.listen();
		}
		server.printUrls();
		const status = await exited;
		if (!stopping) throw new Error(`${binary}: ${status}`);
	} finally {
		stop();
		await child?.exited;
		await rm(directory, { recursive: true, force: true });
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
