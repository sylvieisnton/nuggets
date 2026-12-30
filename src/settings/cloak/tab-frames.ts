import { comboMatches, isCapturingCombo } from './combo';
import { leaveTo, readPanicKeyConfig, silenceMedia, triggerPanic } from './panic';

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
		replace: (url) => leaveTo(url),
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

function observeFrameDocument(doc: Document): void {
	if (observedFrameDocuments.has(doc)) return;
	observedFrameDocuments.add(doc);
	const collections = [doc.getElementsByTagName('iframe'), doc.getElementsByTagName('frame')];
	const scan = () => {
		for (const collection of collections) {
			for (const frame of collection) attachIframe(frame as HTMLIFrameElement);
		}
	};
	scan();
	try {
		doc.addEventListener('load', scan, true);
	} catch {}
}
