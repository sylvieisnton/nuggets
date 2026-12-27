import type { ScramjetClient } from '@mercuryworkshop/scramjet';
import { pageFunction } from './page-realm.ts';
import {
	formActionUrl,
	formParameters,
	isBlankDocument,
	isBlankTarget,
	isForm,
	resolveNewTabUrl,
	shouldOpenNewTab,
	withFormQuery,
} from './new-tab-target.ts';

type ActivationState = {
	cancelled: boolean;
	scheduled: boolean;
	schedule: () => void;
};

export type CaptureSession = {
	documentUrls(): { current: string; base: string } | undefined;
	isConnected(node: Node): boolean;
	canOpenTab(): boolean;
	openSafely(url: string): void;
	begin(event: Event, resolve: () => string | undefined): void;
	finish(event: Event): void;
	clickResolver(event: MouseEvent): (() => string | undefined) | undefined;
	submissionResolver(
		form: HTMLFormElement,
		submitter: HTMLElement | null,
	): (() => string | undefined) | undefined;
	formFor(event: Event): HTMLFormElement | null;
	clearTimers(): void;
};

export function createCaptureSession(
	client: ScramjetClient,
	page: Window,
	doc: Document,
	signal: AbortSignal,
	PageFormData: typeof FormData,
	openNewTab: (url: string) => void,
): CaptureSession {
	const timers = new Set<ReturnType<typeof setTimeout>>();
	const states = new WeakMap<Event, ActivationState>();
	const { attributes } = client;

	const readEventPath = pageFunction<[ScramjetClient, Event], EventTarget[]>(
		client,
		['client', 'event'],
		`try {
	return Array.from(new client.native.Event(event).composedPath());
} catch {
	return Array.from(event.composedPath());
}`,
	);

	const eventPath = (event: Event): EventTarget[] => {
		try {
			return readEventPath(client, event);
		} catch {
			return event.composedPath();
		}
	};

	const readBaseTarget = pageFunction<[ScramjetClient], string | null>(
		client,
		['client'],
		`const base = client.global.document.querySelector("base[target]");
return base ? client.attributes.get(base, "target") : null;`,
	);

	const baseTarget = (): string | null => {
		try {
			return readBaseTarget(client);
		} catch {
			return null;
		}
	};

	const documentUrls = () => {
		try {
			if (signal.aborted || page.document !== doc) return;
			const current = client.url.href;
			let documentBase = current;
			try {
				documentBase = client.fallbackBaseUrl?.().href ?? current;
			} catch {}
			const baseElement = client.baseElement(doc);
			const href = baseElement && attributes.get(baseElement, 'href');
			const base = href == null ? null : URL.parse(href, documentBase);
			return {
				current: documentBase,
				base:
					base && base.protocol !== 'data:' && base.protocol !== 'javascript:'
						? base.href
						: documentBase,
			};
		} catch {}
	};

	const isConnected = (node: Node): boolean => {
		try {
			return Boolean(new client.native.Node(node).isConnected);
		} catch {
			return Boolean(node.isConnected);
		}
	};

	let gestureConsumed = false;
	const resetGesture = () => {
		gestureConsumed = false;
	};
	for (const type of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) {
		page.addEventListener(type, resetGesture, { capture: true, signal });
	}
	const canOpenTab = (): boolean => {
		let activation: UserActivation | undefined;
		try {
			activation = (page.navigator as Navigator | undefined)?.userActivation;
		} catch {
			activation = undefined;
		}
		if (!activation) return true;
		if (!activation.isActive || gestureConsumed) return false;
		gestureConsumed = true;
		return true;
	};

	const openSafely = (url: string) => {
		if (signal.aborted) return;
		try {
			openNewTab(url);
		} catch (error) {
			console.error('Nuggets: could not open a new tab', error);
		}
	};

	const begin = (event: Event, resolve: () => string | undefined) => {
		if (states.has(event) || event.defaultPrevented) return;
		const originalPrevent = event.preventDefault;
		const state: ActivationState = {
			cancelled: false,
			scheduled: false,
			schedule: () => {},
		};
		state.schedule = () => {
			if (state.scheduled || state.cancelled || event.defaultPrevented) return;
			const url = resolve();
			if (url === undefined) return;
			state.scheduled = true;
			try {
				originalPrevent.call(event);
			} catch {}
			if (!canOpenTab()) return;
			const timer = setTimeout(() => {
				timers.delete(timer);
				if (state.cancelled || signal.aborted || page.document !== doc) return;
				openSafely(url);
			}, 0);
			timers.add(timer);
		};
		states.set(event, state);

		try {
			Object.defineProperty(event, 'preventDefault', {
				configurable: true,
				value: function (this: Event) {
					state.cancelled = true;
					return originalPrevent.call(this);
				},
			});
		} catch {}

		const eventRecord = event as unknown as Record<string, unknown>;
		for (const name of ['stopPropagation', 'stopImmediatePropagation']) {
			const original = eventRecord[name];
			if (typeof original !== 'function') continue;
			try {
				Object.defineProperty(event, name, {
					configurable: true,
					value: function (this: Event) {
						if (!state.cancelled && !state.scheduled && !event.defaultPrevented) {
							state.schedule();
						}
						return original.call(this);
					},
				});
			} catch {}
		}
	};

	const finish = (event: Event) => {
		const state = states.get(event);
		if (!state || state.cancelled || event.defaultPrevented) return;
		state.schedule();
	};

	const clickResolver = (event: MouseEvent): (() => string | undefined) | undefined => {
		if (event.button !== (event.type === 'auxclick' ? 1 : 0)) return;
		let link: Element | null = null;
		for (const node of eventPath(event)) {
			try {
				const { localName } = node as Element;
				if (localName === 'a' || localName === 'area') {
					link = node as Element;
					break;
				}
			} catch {}
		}
		if (!link) return;
		const target = attributes.get(link, 'target') || baseTarget();
		if (
			!shouldOpenNewTab({
				target,
				button: event.button,
				ctrlKey: event.ctrlKey,
				metaKey: event.metaKey,
				shiftKey: event.shiftKey,
				altKey: event.altKey,
				defaultPrevented: event.defaultPrevented,
				download: attributes.has(link, 'download'),
			})
		)
			return;
		return () => {
			const urls = documentUrls();
			if (!urls) return;
			const href = attributes.get(link, 'href') ?? attributes.get(link, 'xlink:href');
			if (isBlankDocument(href)) return '';
			return resolveNewTabUrl(href, urls.base);
		};
	};

	const submissionResolver = (
		form: HTMLFormElement,
		submitter: HTMLElement | null,
	): (() => string | undefined) | undefined => {
		const submitterTarget = submitter ? attributes.get(submitter, 'formtarget') : null;
		const formTarget = attributes.get(form, 'target');
		const target = submitterTarget ?? formTarget ?? baseTarget();
		if (!isBlankTarget(target)) return;
		const method =
			(submitter && attributes.get(submitter, 'formmethod')) ??
			attributes.get(form, 'method');
		const normalizedMethod = method?.toLowerCase();
		if (normalizedMethod === 'post' || normalizedMethod === 'dialog') return;
		return () => {
			const urls = documentUrls();
			if (!urls) return;
			const action =
				(submitter && attributes.get(submitter, 'formaction')) ??
				attributes.get(form, 'action');
			const url = formActionUrl(action, urls.base, urls.current);
			if (!url) return;
			try {
				const parameters = formParameters(PageFormData, form, submitter);
				return withFormQuery(url, parameters);
			} catch {}
		};
	};

	const formFor = (event: Event): HTMLFormElement | null => {
		for (const node of eventPath(event)) {
			if (isForm(node)) return node;
		}
		return null;
	};

	return {
		documentUrls,
		isConnected,
		canOpenTab,
		openSafely,
		begin,
		finish,
		clickResolver,
		submissionResolver,
		formFor,
		clearTimers: () => {
			for (const timer of timers) clearTimeout(timer);
			timers.clear();
		},
	};
}
