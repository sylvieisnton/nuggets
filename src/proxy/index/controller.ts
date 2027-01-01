import type { ProxyTransport } from '@mercuryworkshop/proxy-transports';
import type { ScramjetContext } from '@mercuryworkshop/scramjet';
import type { Controller } from '@mercuryworkshop/scramjet-controller';
import { claimMessage, routePath, routes } from '../../shared/routes';
import { rinOptions } from '../rin';
import { controllerApi, wasmPath } from './static-runtime';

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
	const compact = typeof __NUGGETS_STATIC__ !== 'undefined' && __NUGGETS_STATIC__;
	if (typeof __NUGGETS_SINGLE__ !== 'undefined' && __NUGGETS_SINGLE__) {
		throw new Error('This build does not store website cookies.');
	}
	if (!navigator.serviceWorker) {
		throw new Error('The proxy requires a browser with service workers enabled.');
	}

	const [registration, { RinClient }, relay] = await Promise.all([
		navigator.serviceWorker.register(routePath('/proxy-sw.js'), {
			updateViaCache: 'none',
		}),
		import('@sylvieisnton/rin-transport'),
		rinOptions(),
	]);
	if (!registration) throw new Error('Proxy service worker registration was blocked.');
	const { active: serviceworker } = await navigator.serviceWorker.ready;
	if (!serviceworker) throw new Error('Proxy service worker did not activate.');
	if (compact && !(await waitForWorkerControl())) {
		throw new Error('The proxy service worker did not take control. Reload and try again.');
	}
	runtime ??= (async () => {
		if (typeof $scramjet === 'undefined') await loadScript(routePath('/scramjet/scramjet.js'));
		await loadScript(compact ? controllerApi : routePath('/controller/controller.api.js'));
	})().catch((error: unknown) => {
		runtime = undefined;
		throw error;
	});
	await runtime;

	const transport: ProxyTransport = new RinClient(relay);
	await transport.init();
	const routeMap = routes();
	const result = new $scramjetController.Controller({
		serviceworker,
		transport,
		config: compact
			? {
					wasmPath,
					prefix: routeMap.proxyPrefix,
					scramjetPath: routePath('/scramjet/scramjet.js'),
					injectPath: routePath('/controller/controller.inject.js'),
				}
			: {
					prefix: routeMap.proxyPrefix,
					scramjetPath: routePath('/scramjet/scramjet.js'),
					injectPath: routePath('/controller/controller.inject.js'),
					wasmPath: routePath('/scramjet/scramjet.wasm'),
				},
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

async function waitForWorkerControl(): Promise<boolean> {
	const workers = navigator.serviceWorker;
	if (workers.controller) return true;
	return new Promise((resolve) => {
		const finish = () => {
			clearTimeout(timer);
			workers.removeEventListener('controllerchange', finish);
			resolve(!!workers.controller);
		};
		const timer = setTimeout(finish, 2000);
		workers.addEventListener('controllerchange', finish);
		void workers.ready.then(({ active }) => active?.postMessage(claimMessage));
	});
}

export async function proxiedUrl(target: string): Promise<string | undefined> {
	if (
		(typeof __NUGGETS_SINGLE__ !== 'undefined' && __NUGGETS_SINGLE__) ||
		!navigator.serviceWorker
	)
		return;
	const owner = await ensureController();
	if (!(await waitForWorkerControl())) return;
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
