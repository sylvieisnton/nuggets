import { isProxyRequest, trackDownload, withDownloadFilename } from './download.ts';
import { deleteStaleShellCaches, handleShellRequest, precacheShell } from './offline.ts';
import { withNavigationSandbox } from './sandbox.ts';

declare const self: ServiceWorkerGlobalScope & {
	readonly $scramjetController: {
		shouldRoute(event: FetchEvent): boolean;
		route(event: FetchEvent): Promise<Response>;
	};
};

import { controllerWorkerPath } from '../../shared/paths.ts';
import { claimMessage } from '../../shared/routes.ts';

if (!__PROXY_SCRIPTS__) importScripts(controllerWorkerPath);

self.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	if (
		__PROXY_SCRIPTS__ &&
		event.request.method === 'GET' &&
		url.origin === self.location.origin
	) {
		const source = Object.hasOwn(__PROXY_SCRIPTS__, url.pathname)
			? __PROXY_SCRIPTS__[url.pathname]
			: undefined;
		if (source) {
			event.respondWith(
				new Response(source, { headers: { 'content-type': 'text/javascript' } }),
			);
			return;
		}
	}
	if (isProxyRequest(event.request) && self.$scramjetController.shouldRoute(event)) {
		event.respondWith(
			(async () => {
				const response = await self.$scramjetController.route(event);
				const download = withDownloadFilename(response, event.request.url, event.request);
				const sandboxed = withNavigationSandbox(download, event.request);
				trackDownload(
					sandboxed,
					event.request,
					event.clientId || event.resultingClientId,
				).catch(() => {});
				return sandboxed;
			})(),
		);
		return;
	}
	handleShellRequest(event);
});

self.addEventListener('message', (event) => {
	if (event.data === claimMessage) event.waitUntil(self.clients.claim());
});

self.addEventListener('install', (event) => {
	event.waitUntil(precacheShell());
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			await deleteStaleShellCaches();
			await self.clients.claim();
		})(),
	);
});
