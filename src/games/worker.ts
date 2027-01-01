import { importCatalog, type CatalogRequest } from './catalog-import';

self.addEventListener('message', async (event: MessageEvent<CatalogRequest>) => {
	self.postMessage(await importCatalog(event.data));
});
