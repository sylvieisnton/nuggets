import { BareResponse } from '@mercuryworkshop/proxy-transports';
import type { RinClient } from '@sylvieisnton/rin-transport';
import { adblockBlocksRequest } from '../../adblock';
import { isBlockedProxyUrl } from '../blocked-hosts';
import { rinOptions } from '../rin';
import { navigationUrl } from '../url';
import type { ChangeListener, ErrorListener, ProxyFrame, ProxyFrameOptions } from './types';

const elements = new Set(
	'a abbr article aside b blockquote br caption code dd del details div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i kbd li main mark nav ol p pre q s samp section small span strong sub summary sup table tbody td th thead time tr u ul var'.split(
		' ',
	),
);
const omitted = new Set(
	'applet audio base button embed form iframe input link math meta noscript object script select style svg template textarea video'.split(
		' ',
	),
);
const maxPageSize = 4 * 1024 * 1024;
const policy =
	"default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";

let client: Promise<RinClient> | undefined;

function relayClient(): Promise<RinClient> {
	client ??= Promise.all([import('@sylvieisnton/rin-transport'), rinOptions()])
		.then(async ([{ RinClient }, options]) => {
			const transport = new RinClient(options);
			try {
				await transport.init();
				return transport;
			} catch (error) {
				transport.close();
				throw error;
			}
		})
		.catch((error: unknown) => {
			client = undefined;
			throw error;
		});
	return client;
}

function linkTarget(value: string | null, base: string): string | undefined {
	if (!value) return;
	try {
		return navigationUrl(new URL(value, base).href);
	} catch {}
}

function safeDocument(source: string, url: string, plainText: boolean): string {
	const container = document.createElement('div');
	let title = '';
	if (plainText) {
		const pre = document.createElement('pre');
		pre.textContent = source;
		container.append(pre);
	} else {
		const template = document.createElement('template');
		template.innerHTML = source;
		title = template.content.querySelector('title')?.textContent ?? '';
		const base =
			linkTarget(
				template.content.querySelector('base[href]')?.getAttribute('href') ?? null,
				url,
			) ?? url;
		const copy = (parent: Node, target: HTMLElement, depth: number) => {
			if (depth > 128) return;
			for (const node of parent.childNodes) {
				if (node.nodeType === Node.TEXT_NODE) {
					target.append(document.createTextNode(node.textContent ?? ''));
					continue;
				}
				if (
					!(node instanceof Element) ||
					node.namespaceURI !== 'http://www.w3.org/1999/xhtml'
				)
					continue;
				const tag = node.localName;
				if (tag === 'title' || omitted.has(tag)) continue;
				if (tag === 'img') {
					const alt = node.getAttribute('alt');
					if (alt) target.append(document.createTextNode(alt));
					continue;
				}
				if (!elements.has(tag)) {
					copy(node, target, depth + 1);
					continue;
				}
				const element = document.createElement(tag);
				if (node.id) element.id = node.id;
				if (node.hasAttribute('title')) element.title = node.getAttribute('title') ?? '';
				if (tag === 'a') {
					const href = linkTarget(node.getAttribute('href'), base);
					if (href) {
						element.setAttribute('href', '#');
						element.dataset.target = href;
						if (node.getAttribute('target') === '_blank') element.dataset.newTab = '';
					}
				}
				copy(node, element, depth + 1);
				target.append(element);
			}
		};
		copy(template.content, container, 0);
	}
	const heading = document.createElement('title');
	heading.textContent = title || new URL(url).hostname;
	return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{color-scheme:light dark}body{font:1rem/1.55 system-ui;max-width:72rem;margin:2rem auto;padding:0 1rem;overflow-wrap:anywhere}pre{white-space:pre-wrap}td,th{padding:.25rem .5rem}a{cursor:pointer}</style>${heading.outerHTML}</head><body>${container.innerHTML}</body></html>`;
}

async function fetchDocument(
	input: string,
	signal: AbortSignal,
): Promise<{ url: string; html: string }> {
	const transport = await relayClient();
	let url = input;
	for (let redirects = 0; redirects <= 10; redirects++) {
		signal.throwIfAborted();
		if (
			isBlockedProxyUrl(url) ||
			adblockBlocksRequest(url, { destination: 'document', topLevel: true })
		) {
			throw new Error('This address is blocked by your browsing rules.');
		}
		const response = BareResponse.fromTransferrableResponse(
			await transport.request(
				new URL(url),
				'GET',
				null,
				[['accept', 'text/html, application/xhtml+xml, text/plain;q=0.8']],
				signal,
			),
			url,
		);
		if ([301, 302, 303, 307, 308].includes(response.status)) {
			await response.body?.cancel();
			const target = linkTarget(response.headers.get('location'), url);
			if (!target) throw new Error('Invalid redirect.');
			url = target;
			continue;
		}
		const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
		const plainText = mime === 'text/plain';
		if (!plainText && mime !== 'text/html' && mime !== 'application/xhtml+xml') {
			await response.body?.cancel();
			throw new Error('This build can display HTML and plain text pages.');
		}
		const reader = response.body?.getReader();
		const decoder = new TextDecoder();
		let source = '';
		let size = 0;
		if (reader) {
			try {
				for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
					size += chunk.value.byteLength;
					if (size > maxPageSize) {
						await reader.cancel();
						throw new Error('The page exceeds the 4 MiB limit.');
					}
					source += decoder.decode(chunk.value, { stream: true });
				}
			} finally {
				reader.releaseLock();
			}
		}
		return { url, html: safeDocument(source + decoder.decode(), url, plainText) };
	}
	throw new Error('Too many redirects.');
}

export function createDocumentFrame({ onFrame, onNewTab }: ProxyFrameOptions): ProxyFrame {
	const element = document.createElement('iframe');
	element.title = 'Proxied document';
	element.sandbox.add('allow-same-origin');
	const changes = new Set<ChangeListener>();
	const errors = new Set<ErrorListener>();
	let sequence = 0;
	let disposed = false;
	let address: string | undefined;
	let request: AbortController | undefined;
	let pending: { url: string; html: string; sequence: number } | undefined;

	function navigate(input: string): void {
		if (disposed) return;
		const current = ++sequence;
		request?.abort();
		const next = new AbortController();
		request = next;
		address = input;
		pending = undefined;
		void Promise.resolve()
			.then(() => fetchDocument(navigationUrl(input), next.signal))
			.then((page) => {
				if (current !== sequence) return;
				pending = { ...page, sequence: current };
				element.srcdoc = page.html;
			})
			.catch((error: unknown) => {
				if (current !== sequence) return;
				for (const listener of errors) {
					listener(
						`Could not load the proxied page: ${error instanceof Error ? error.message : String(error)}`,
					);
				}
			});
	}

	function loaded(): void {
		const doc = element.contentDocument;
		const win = element.contentWindow;
		if (!doc || !win || doc.URL !== 'about:srcdoc' || pending?.sequence !== sequence) return;
		const { url } = pending;
		pending = undefined;
		address = url;
		const follow = (event: MouseEvent) => {
			const target = (event.target as Element | null)?.closest?.<HTMLAnchorElement>(
				'a[data-target]',
			);
			const href = target?.dataset.target;
			if (!href) return;
			event.preventDefault();
			if (
				target.hasAttribute('data-new-tab') ||
				event.button === 1 ||
				event.ctrlKey ||
				event.metaKey
			) {
				onNewTab?.(href);
			} else if (event.button === 0) {
				navigate(href);
			}
		};
		doc.addEventListener('click', follow);
		doc.addEventListener('auxclick', follow);
		try {
			onFrame?.(win);
		} catch {}
		for (const listener of changes) listener(url, doc.title);
	}

	element.addEventListener('load', loaded);
	return {
		element,
		navigate,
		traverse: () => false,
		reload: () => {
			if (address) navigate(address);
		},
		onChange: (listener) => changes.add(listener),
		onError: (listener) => errors.add(listener),
		onIcon: () => {},
		dispose: () => {
			disposed = true;
			sequence++;
			request?.abort();
			pending = undefined;
			changes.clear();
			errors.clear();
			element.removeEventListener('load', loaded);
			element.remove();
		},
	};
}
