import type { ScramjetClient } from '@mercuryworkshop/scramjet';
import { pageFunction } from './page-realm.ts';
import { createCaptureSession, type CaptureSession } from './new-tab-capture.ts';
import {
	hasNamedWindow,
	isBlankDocument,
	isBlankTarget,
	isForm,
	resolveNewTabUrl,
	shouldCaptureWindowOpen,
} from './new-tab-target.ts';

export {
	formGetUrl,
	hasNamedWindow,
	isBlankDocument,
	isBlankTarget,
	resolveNewTabUrl,
	shouldCaptureWindowOpen,
	shouldOpenNewTab,
} from './new-tab-target.ts';

export function captureNewTabs(
	client: ScramjetClient,
	page: Window,
	openNewTab: (url: string) => void,
	frameSignal?: AbortSignal,
): (superseded?: boolean) => void {
	const events = new AbortController();
	let superseded = false;
	let session: CaptureSession | undefined;
	const stop = (replaced = false) => {
		superseded ||= replaced;
		events.abort();
		session?.clearTimers();
	};
	const signal = frameSignal ? AbortSignal.any([events.signal, frameSignal]) : events.signal;

	try {
		const doc = page.document;
		const PageFormData = (page as Window & typeof globalThis).FormData ?? FormData;
		session = createCaptureSession(client, page, doc, signal, PageFormData, openNewTab);
		const {
			begin,
			finish,
			clickResolver,
			submissionResolver,
			formFor,
			documentUrls,
			isConnected,
			canOpenTab,
			openSafely,
		} = session;

		const clickCapture = (event: Event) => {
			try {
				const resolve = clickResolver(event as MouseEvent);
				if (resolve) begin(event, resolve);
			} catch {}
		};
		const clickBubble = (event: Event) => {
			try {
				finish(event);
			} catch {}
		};

		const submitCapture = (event: Event) => {
			try {
				if (event.defaultPrevented) return;
				const form = formFor(event);
				if (!form) return;
				const submitter = (event as SubmitEvent).submitter ?? null;
				const resolve = submissionResolver(form, submitter);
				if (resolve) begin(event, resolve);
			} catch {}
		};
		const submitBubble = (event: Event) => {
			try {
				finish(event);
			} catch {}
		};

		page.addEventListener('click', clickCapture, { capture: true, signal });
		page.addEventListener('click', clickBubble, { signal });
		page.addEventListener('auxclick', clickCapture, { capture: true, signal });
		page.addEventListener('auxclick', clickBubble, { signal });
		page.addEventListener('submit', submitCapture, { capture: true, signal });
		page.addEventListener('submit', submitBubble, { signal });
		page.addEventListener(
			'pagehide',
			(event) => {
				if (!(event as PageTransitionEvent).persisted) stop();
			},
			{ signal },
		);

		const shadowRoots = new WeakSet<object>();
		const attachShadowListeners = (root: ShadowRoot | null | undefined) => {
			if (!root || shadowRoots.has(root)) return;
			shadowRoots.add(root);
			try {
				root.addEventListener('submit', submitCapture, {
					capture: true,
					signal,
				});
				root.addEventListener('submit', submitBubble, { signal });
			} catch {}
			scan(root);
		};
		const collectShadowRoots = pageFunction<[ScramjetClient, ShadowRoot | null], ShadowRoot[]>(
			client,
			['client', 'root'],
			`const roots = [];
const seen = new Set();
const visit = (scope) => {
	if (!scope) return;
	for (const element of scope.querySelectorAll("*")) {
		const shadow = element.shadowRoot;
		if (!shadow || seen.has(shadow)) continue;
		seen.add(shadow);
		roots.push(shadow);
		visit(shadow);
	}
};
visit(client.global.document);
if (root) visit(root);
return roots;`,
		);
		const scan = (root?: ShadowRoot | null) => {
			let roots: ShadowRoot[];
			try {
				roots = collectShadowRoots(client, root ?? null);
			} catch {
				return;
			}
			for (const shadow of roots) attachShadowListeners(shadow);
		};
		scan();
		if (doc.readyState === 'loading') {
			doc.addEventListener('DOMContentLoaded', () => scan(), {
				once: true,
				signal,
			});
		}

		client.Proxy('Element.prototype.attachShadow', {
			apply(ctx) {
				const root = ctx.call() as ShadowRoot;
				if (!signal.aborted) attachShadowListeners(root);
				return root;
			},
		});

		client.Proxy('open', {
			apply(ctx) {
				const [href, target] = ctx.args;
				if (superseded) return ctx.call();
				if (!signal.aborted) {
					if (!shouldCaptureWindowOpen(target)) return ctx.call();
					if (
						typeof target === 'string' &&
						target !== '' &&
						!isBlankTarget(target) &&
						hasNamedWindow(client, target)
					) {
						return ctx.call();
					}
				}
				ctx.return(null);
				const urls = documentUrls();
				if (!urls) return null;
				const rawHref = href == null ? '' : String(href);
				const url =
					rawHref === '' || isBlankDocument(rawHref)
						? ''
						: resolveNewTabUrl(rawHref, urls.base);
				if (url !== undefined && canOpenTab()) openSafely(url);
				return null;
			},
		});

		client.Proxy('HTMLFormElement.prototype.submit', {
			apply(ctx) {
				const form = ctx.this;
				if (signal.aborted || !isForm(form) || !isConnected(form)) return ctx.call();
				const resolve = submissionResolver(form, null);
				const url = resolve?.();
				if (url === undefined) return ctx.call();
				ctx.return(undefined);
				if (canOpenTab()) openSafely(url);
			},
		});
	} catch {
		stop();
	}
	return stop;
}

export function captureClientNewTabs(
	client: ScramjetClient,
	page: Window,
	openNewTab: (url: string) => void,
	frameSignal?: AbortSignal,
): void {
	let stop = captureNewTabs(client, page, openNewTab, frameSignal);
	const sync = client.syncDocumentInit;
	client.syncDocumentInit = (...args) => {
		sync.apply(client, args);
		stop(true);
		stop = captureNewTabs(client, page, openNewTab, frameSignal);
	};
}
