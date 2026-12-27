import { comboMatches, isCapturingCombo } from './combo';
import { readPanicKeyConfig, silenceMedia, triggerPanic } from './panic';

function handleCloakKeydown(event: KeyboardEvent): void {
	if (isCapturingCombo() || !event.isTrusted) return;
	if (event.isComposing || event.key === 'Process') return;
	const config = readPanicKeyConfig();
	if (!config.enabled || !config.combo || !config.url) return;
	if (!comboMatches(event, config.combo)) return;
	event.preventDefault();
	event.stopPropagation();
	if (event.repeat) return;
	triggerPanic(config, {
		silence: () => silenceMedia(),
		replace: (url) => window.location.replace(url),
	});
}

const watchedCloakWindows = new WeakMap<Window, Document>();
const watchedIframes = new WeakSet<HTMLIFrameElement | HTMLFrameElement>();
const observedFrameDocuments = new WeakSet<Document>();

export function watchCloakFrame(win: Window | null | undefined): void {
	if (!win) return;
	let doc: Document;
	try {
		doc = win.document;
	} catch {
		return;
	}
	if (!doc) return;
	if (watchedCloakWindows.get(win) === doc) return;
	watchedCloakWindows.set(win, doc);
	try {
		win.addEventListener('keydown', handleCloakKeydown, true);
	} catch {}
	observeFrameDocument(doc);
}

function attachIframe(iframe: HTMLIFrameElement | HTMLFrameElement): void {
	if (!watchedIframes.has(iframe)) {
		watchedIframes.add(iframe);
		iframe.addEventListener('load', () => watchCloakFrame(iframe.contentWindow));
	}
	try {
		watchCloakFrame(iframe.contentWindow);
	} catch {}
}

function scanFrameNodes(nodes: Iterable<Node>): void {
	for (const node of nodes) {
		if (node.nodeType !== 1) continue;
		const element = node as Element;
		if (element.tagName === 'IFRAME' || element.tagName === 'FRAME') {
			attachIframe(element as HTMLIFrameElement);
		}
		let children: Element[] = [];
		try {
			children = Array.from(element.querySelectorAll('iframe, frame'));
		} catch {}
		for (const frame of children) attachIframe(frame as HTMLIFrameElement);
	}
}

function observeFrameDocument(doc: Document): void {
	if (observedFrameDocuments.has(doc)) return;
	observedFrameDocuments.add(doc);
	try {
		scanFrameNodes(Array.from(doc.querySelectorAll('iframe, frame')));
	} catch {}
	if (typeof MutationObserver === 'undefined') return;
	const root = doc.documentElement ?? doc;
	if (!root) return;
	try {
		const observer = new MutationObserver((mutations) => {
			for (const mutation of mutations) scanFrameNodes(mutation.addedNodes);
		});
		observer.observe(root, { childList: true, subtree: true });
	} catch {}
}
