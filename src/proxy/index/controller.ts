import type { ProxyTransport } from '@mercuryworkshop/proxy-transports';
import type { ScramjetContext } from '@mercuryworkshop/scramjet';
import type { Controller } from '@mercuryworkshop/scramjet-controller';
import { currentWispServer } from '../wisp';

let controller: Promise<Controller> | undefined;
let runtime: Promise<void> | undefined;
let iconContext: Promise<ScramjetContext> | undefined;

function loadScript(path: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const script = document.createElement('script');
		script.src = path;
		script.onload = () => resolve();
		script.onerror = () => {
			script.remove();
			reject(new Error(`Could not load ${path}`));
		};
		document.head.append(script);
	});
}

async function initController(): Promise<Controller> {
	if (!navigator.serviceWorker) {
		throw new Error('The proxy requires a browser with service workers enabled.');
	}

	runtime ??= (async () => {
		if (typeof $scramjet === 'undefined') await loadScript('/scramjet/scramjet.js');
		await loadScript('/controller/controller.api.js');
	})().catch((error: unknown) => {
		runtime = undefined;
		throw error;
	});

	const [, registration, { default: LibcurlClient }] = await Promise.all([
		runtime,
		navigator.serviceWorker.register('/proxy-sw.js', {
			updateViaCache: 'none',
		}),
		import('@mercuryworkshop/libcurl-transport'),
	]);
	if (!registration) throw new Error('Proxy service worker registration was blocked.');
	const { active: serviceworker } = await navigator.serviceWorker.ready;
	if (!serviceworker) throw new Error('Proxy service worker did not activate.');

	const transport: ProxyTransport = new LibcurlClient({
		wisp: currentWispServer(),
	});
	await transport.init();
	const result = new $scramjetController.Controller({
		serviceworker,
		transport,
	});
	await result.wait();
	return result;
}

export function ensureController(): Promise<Controller> {
	controller ??= initController().catch((error: unknown) => {
		controller = undefined;
		throw error;
	});
	return controller;
}

export async function applyWispServer(endpoint: string = currentWispServer()): Promise<string> {
	const pending = controller;
	if (!pending) return endpoint;
	let owner: Controller;
	try {
		owner = await pending;
	} catch (error) {
		controller = undefined;
		throw error;
	}
	const { default: LibcurlClient } = await import('@mercuryworkshop/libcurl-transport');
	const transport: ProxyTransport = new LibcurlClient({ wisp: endpoint });
	await transport.init();
	owner.setTransport(transport);
	return endpoint;
}

export async function proxiedUrl(target: string): Promise<string | undefined> {
	if (!navigator.serviceWorker) return;
	const owner = await ensureController();
	await navigator.serviceWorker.ready;
	if (!navigator.serviceWorker.controller) {
		await new Promise<void>((resolve) => {
			const timer = setTimeout(resolve, 2000);
			navigator.serviceWorker.addEventListener(
				'controllerchange',
				() => {
					clearTimeout(timer);
					resolve();
				},
				{ once: true },
			);
		});
	}
	if (!navigator.serviceWorker.controller) return;
	iconContext ??= (async () => {
		const frame = owner.createFrame();
		return frame.context;
	})().catch((error: unknown) => {
		iconContext = undefined;
		throw error;
	});
	const context = await iconContext;
	const url = new URL(target);
	const meta = { origin: url, base: url } as never;
	const rewritten = $scramjet.rewriteUrl(target, context, meta);
	return rewritten.startsWith(context.prefix.href) ? rewritten : undefined;
}

export async function unproxiedUrl(url: string): Promise<string | undefined> {
	const context = await iconContext;
	if (!context || !url.startsWith(context.prefix.href)) return;
	return $scramjet.unrewriteUrl(url, context);
}
