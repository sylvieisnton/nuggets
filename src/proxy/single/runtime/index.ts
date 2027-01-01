import { config, define, isWeb, post, resolveUrl } from './bridge';
import { installCaches } from './caches';
import { installDatabase } from './database';
import { installElements } from './elements';
import { go, installLocation } from './location';
import { installNetwork } from './network';
import { installSprites } from './sprites';
import { installStorage } from './storage';
import { installWorkers } from './workers';

function followLink(event: MouseEvent): void {
	if (event.defaultPrevented || event.button > 1) return;
	const link = event
		.composedPath()
		.find(
			(node): node is HTMLAnchorElement | HTMLAreaElement =>
				node instanceof HTMLAnchorElement || node instanceof HTMLAreaElement,
		);
	const href = link?.getAttribute('href');
	if (!link || href === null || href === undefined || link.hasAttribute('download')) return;
	if (/^\s*javascript:/i.test(href)) return;
	event.preventDefault();
	if (href.startsWith('#')) {
		if (href.length > 1) go(href);
		else scrollTo(0, 0);
		return;
	}
	go(
		resolveUrl(href)?.href ?? link.href,
		link.target === '_blank' || event.button === 1 || event.ctrlKey || event.metaKey,
	);
}

function submitForm(form: HTMLFormElement, submitter?: HTMLElement | null): void {
	const read = (name: string, fallback: string) =>
		submitter?.getAttribute(`form${name}`) ?? form.getAttribute(name) ?? fallback;
	const method = read('method', 'get').toUpperCase();
	if (method === 'DIALOG') return;
	const url = resolveUrl(read('action', '') || config.url);
	if (!isWeb(url)) return;
	const data = new FormData(form, submitter);
	const newTab = read('target', '') === '_blank';
	const encoded = new URLSearchParams();
	for (const [name, value] of data) {
		encoded.append(name, typeof value === 'string' ? value : value.name);
	}
	if (method !== 'POST') {
		url.search = encoded.toString();
		go(url.href, newTab);
		return;
	}
	const multipart = read('enctype', '') === 'multipart/form-data';
	const request = new Request(url, { method, body: multipart ? data : encoded });
	void request.arrayBuffer().then((body) => {
		post('navigate', {
			url: url.href,
			method,
			body,
			contentType: request.headers.get('content-type') ?? undefined,
		});
	});
}

function installEvents(): void {
	window.addEventListener('click', followLink);
	window.addEventListener('auxclick', followLink);
	window.addEventListener('submit', (event) => {
		if (event.defaultPrevented) return;
		event.preventDefault();
		submitForm(event.target as HTMLFormElement, event.submitter);
	});
	HTMLFormElement.prototype.submit = function () {
		submitForm(this);
	};
	define(window, 'open', {
		writable: true,
		value: (url?: string | URL) => {
			if (url) go(url, true);
			return { closed: false, close() {}, focus() {}, blur() {}, postMessage() {} };
		},
	});

	for (const type of ['pointerdown', 'focusin']) {
		window.addEventListener(type, () => post('focus', {}), true);
	}
	window.addEventListener('keydown', (event) => {
		if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key !== 'Escape') return;
		const { key, code, ctrlKey, metaKey, altKey, shiftKey } = event;
		post('key', { key, code, ctrlKey, metaKey, altKey, shiftKey });
	});
	window.addEventListener('message', (event) => {
		const url = (event.data as { __nFrameNavigate?: unknown } | null)?.__nFrameNavigate;
		if (typeof url !== 'string') return;
		event.stopImmediatePropagation();
		for (const frame of document.querySelectorAll('iframe')) {
			if (frame.contentWindow === event.source) frame.src = url;
		}
	});

	if (config.depth) return;
	let title = '';
	let observed = false;
	const report = () => {
		if (document.title === title) return;
		title = document.title;
		post('title', { title });
	};
	document.addEventListener('DOMContentLoaded', () => {
		title = document.title;
		if (observed) return;
		observed = true;
		new MutationObserver(report).observe(document.head, {
			subtree: true,
			childList: true,
			characterData: true,
		});
	});
}

document.currentScript?.remove();
installLocation();
installStorage();
installDatabase();
installCaches();
installNetwork();
installWorkers();
installElements();
installSprites();
installEvents();
Reflect.deleteProperty(window, '__nConfig');
