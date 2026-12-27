import { isProxyRequest, trackDownload, withDownloadFilename } from './download.ts';
import { deleteStaleShellCaches, handleShellRequest, precacheShell } from './offline.ts';
import { withNavigationSandbox } from './sandbox.ts';

declare const self: ServiceWorkerGlobalScope & {
	readonly $scramjetController: {
		shouldRoute(event: FetchEvent): boolean;
		route(event: FetchEvent): Promise<Response>;
	};
};

importScripts('/controller/controller.sw.js');

self.addEventListener('fetch', (event) => {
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
