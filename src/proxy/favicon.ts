import type { ScramjetClient } from '@mercuryworkshop/scramjet';
import { productionEngineNamespace } from '../shared/engine.ts';
import { pageFunction } from './page-realm.ts';

type IconLink = { rel: string; href: string | null };

function iconCandidates(links: Iterable<IconLink>, pageUrl: URL, baseUrl: URL): string[] {
	const icons: string[] = [];
	const touchIcons: string[] = [];
	for (const { rel, href } of links) {
		const tokens = rel.toLowerCase().split(/[\t\n\f\r ]+/);
		const list = tokens.includes('icon')
			? icons
			: tokens.includes('apple-touch-icon') || tokens.includes('apple-touch-icon-precomposed')
				? touchIcons
				: undefined;
		if (!list || !href?.trim()) continue;
		const url = URL.parse(href, baseUrl);
		if (
			url &&
			(url.protocol === 'https:' ||
				url.protocol === 'http:' ||
				url.protocol === 'blob:' ||
				/^data:image\//i.test(url.href))
		) {
			list.push(url.href);
		}
	}
	const candidates = [...icons.reverse(), ...touchIcons.reverse()];
	if (pageUrl.protocol === 'https:' || pageUrl.protocol === 'http:') {
		candidates.push(new URL('/favicon.ico', pageUrl).href);
	}
	return [...new Set(candidates)];
}

export function afterParsed(
	doc: Pick<Document, 'readyState' | 'addEventListener'>,
	callback: () => void,
	options?: Omit<AddEventListenerOptions, 'once'>,
): void {
	if (doc.readyState !== 'loading') {
		callback();
		return;
	}
	doc.addEventListener('DOMContentLoaded', callback, {
		once: true,
		...options,
	});
}

type PageLinkWatcher = {
	links(): IconLink[];
	observe(): void;
	disconnect(): void;
};

function createPageLinkWatcher(client: ScramjetClient, onChange: () => void): PageLinkWatcher {
	const namespace = import.meta.env.PROD ? productionEngineNamespace : 'scramjet';
	const install = pageFunction<[ScramjetClient, () => void], PageLinkWatcher>(
		client,
		['client', 'onChange'],
		`const document = client.global.document;
let observer = null;
const relevant = (node) =>
	node.nodeType === 1 &&
	(node.matches("link, base") || node.querySelector("link, base") !== null);
return {
	links() {
		return Array.from(document.querySelectorAll("link[rel][href]"), (link) => {
			const rawHref = client.attributes.raw.get(link, "href");
			return {
				rel: client.attributes.get(link, "rel") ?? "",
				href:
					rawHref?.startsWith(client.context.prefix.href)
						? client.attributes.get(link, "href")
						: rawHref,
			};
		});
	},
	observe() {
		if (observer) return;
		observer = new MutationObserver((records) => {
			for (const record of records) {
				if (record.type === "attributes") {
					if (record.target.matches("link, base")) {
						onChange();
						return;
					}
				} else if (
					Array.from(record.addedNodes).some(relevant) ||
					Array.from(record.removedNodes).some(relevant)
				) {
					onChange();
					return;
				}
			}
		});
		observer.observe(document, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["rel", "href", "${namespace}-attr-href"],
		});
	},
	disconnect() {
		if (!observer) return;
		observer.disconnect();
		observer = null;
	},
};`,
	);

	return install(client, onChange);
}

export function watchPageIcon(
	doc: Document,
	client: ScramjetClient,
	notify: (src: string | undefined) => void,
	onEmpty?: () => void,
) {
	let candidates: string[] = [];
	let pending: HTMLImageElement | undefined;
	const cancel = () => {
		if (!pending) return;
		pending.onload = pending.onerror = null;
		pending.removeAttribute('src');
		pending = undefined;
	};
	const pageLinks = createPageLinkWatcher(client, () => update());
	const update = () => {
		if (doc.readyState === 'loading') return;
		const links = pageLinks.links();
		const next = iconCandidates(links, client.url, client.meta.base);
		if (next.length === candidates.length && next.every((url, i) => url === candidates[i])) {
			return;
		}
		cancel();
		candidates = next;

		const tryNext = next.values();
		const load = () => {
			cancel();
			for (const url of tryNext) {
				const src = URL.parse(client.rewriteUrl(url))?.href;
				if (!src?.startsWith(client.context.prefix.href)) continue;
				const image = new Image();
				pending = image;
				image.onload = () => {
					cancel();
					notify(src);
				};
				image.onerror = load;
				image.src = src;
				return;
			}
			onEmpty?.();
		};
		load();
		notify(undefined);
	};

	return {
		update,
		observe: () => {
			pageLinks.observe();
			update();
		},
		disconnect: () => {
			pageLinks.disconnect();
			cancel();
			candidates = [];
		},
	};
}
