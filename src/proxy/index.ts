import { registerFramePrivacy } from './frame-privacy';
import { PageHistory, type NavigationKind, type PageHistoryEntry } from './history.ts';
import { ensureController } from './index/controller.ts';
import { registerFetchHooks, topLevelNativeUrl } from './index/frame-fetch.ts';
import { registerPageSession, type FrameSessionState } from './index/frame-session.ts';
import { fragmentOf } from './index/navigation.ts';
import { navigationUrl } from './url.ts';
import type {
	ChangeListener,
	ErrorListener,
	IconListener,
	NavigationLike,
	ProxyFrame,
	ProxyFrameOptions,
} from './index/types.ts';

export type { NavigationKind } from './history.ts';
export { proxiedUrl, unproxiedUrl } from './index/controller.ts';
export type { ProxyFrameOptions } from './index/types.ts';

export async function createProxyFrame({
	onNewTab,
	onFrame,
	isPrivate = () => true,
}: ProxyFrameOptions = {}): Promise<ProxyFrame> {
	if (typeof __NUGGETS_SINGLE__ !== 'undefined' && __NUGGETS_SINGLE__) {
		const { createDocumentFrame } = await import('./single/frame.ts');
		return createDocumentFrame({ onNewTab, onFrame });
	}
	const owner = await ensureController();
	const frame = owner.createFrame();
	const { element } = frame;
	element.title = 'Proxied page';
	const unregisterPrivacy = registerFramePrivacy(frame.prefix, isPrivate);

	const listeners = new Set<ChangeListener>();
	const errorListeners = new Set<ErrorListener>();
	const iconListeners = new Set<IconListener>();
	const newTabEvents = new AbortController();
	const state = {
		disposed: false,
		lastUrl: undefined as string | undefined,
		requestedUrl: undefined as string | undefined,
		previousDocument: undefined as Document | null | undefined,
		requestError: undefined as string | undefined,
		traversalRequested: false,
		documentKind: 'navigate' as NavigationKind,
		pageHistory: undefined as PageHistory | undefined,
		pageWindow: undefined as Window | undefined,
		topClient: undefined as FrameSessionState['topClient'],
		pendingNavigation: undefined as NavigationLike | undefined,
		replaying: false,
		iconDocument: undefined as Document | undefined,
		cleanupPage: undefined as (() => void) | undefined,
	};
	let lastTitle: string | undefined;
	let lastIcon: string | undefined;
	let lastIconSettled = false;
	const notify = (
		url: string,
		title: string | undefined,
		kind: NavigationKind = state.documentKind,
		force = false,
	) => {
		if (!force && url === state.lastUrl && title === lastTitle) return;
		state.lastUrl = url;
		lastTitle = title;
		for (const listener of listeners) listener(url, title, kind);
	};
	const notifyIcon = (src: string | undefined, settled = false) => {
		if (src === lastIcon && settled === lastIconSettled) return;
		lastIcon = src;
		lastIconSettled = settled;
		for (const listener of iconListeners) listener(src, settled);
	};

	const hooks = new $scramjetController.ManagedPlugin('nuggets-navigation', []);
	const untap = (hook: unknown) => {
		const { tap, key } = hook as {
			tap: { callbacks: Record<string, { plugin: unknown }[]> };
			key: string;
		};
		const callbacks = tap.callbacks[key];
		if (callbacks) {
			tap.callbacks[key] = callbacks.filter(({ plugin }) => plugin !== hooks);
		}
	};

	registerPageSession({
		frame,
		element,
		hooks,
		newTabSignal: newTabEvents.signal,
		onFrame,
		onNewTab,
		untap,
		state,
		notify,
		notifyIcon,
	});

	registerFetchHooks({ frame, hooks, element, state });

	const load = () => {
		const error = state.requestError;
		let url: string | undefined;
		let title: string | undefined;
		let doc: Document | null | undefined;
		try {
			doc = element.contentDocument;
			if (doc && doc === state.previousDocument) return;
			const raw = element.contentWindow?.location.href;
			if (raw === 'about:blank' && !error) return;
			if (raw?.startsWith(frame.context.prefix.href)) {
				title = doc?.title || undefined;
				url = $scramjet.unrewriteUrl(raw, frame.context);
			}
		} catch {}
		const committed = state.previousDocument !== undefined;
		state.previousDocument = undefined;
		state.requestError = undefined;
		if (!doc || doc !== state.iconDocument) notifyIcon(undefined);
		if (url !== undefined) {
			notify(url, title, state.documentKind, committed);
		} else {
			state.lastUrl = lastTitle = undefined;
			const message = error
				? `Could not load the proxied page: ${error}`
				: 'Could not load the proxied page.';
			for (const listener of errorListeners) listener(message);
		}
	};
	element.addEventListener('load', load);

	const control = (action: () => void) => {
		try {
			action();
			return true;
		} catch {
			return false;
		}
	};

	return {
		element,
		navigate: (input) => {
			const url = navigationUrl(input);
			state.requestedUrl = url;
			state.requestError = undefined;
			state.previousDocument = element.contentDocument;
			frame.go(url);
		},
		traverse: (target, direction) => {
			if (state.disposed || !state.pageHistory || !state.pageWindow) return false;
			const index = state.pageHistory.findTarget(target, direction);
			if (index === undefined) return false;
			const entry: PageHistoryEntry | undefined = state.pageHistory.entryAt(index);
			if (!entry) return false;
			const page = state.pageWindow;
			const oldNativeUrl = topLevelNativeUrl(element);
			state.replaying = true;
			try {
				page.history.replaceState(entry.state, '', entry.url);
				if (!state.pageHistory.moveTo(index)) return false;
				const newNativeUrl = topLevelNativeUrl(element);
				const PopStateEventCtor = (
					page as unknown as { PopStateEvent?: typeof PopStateEvent }
				).PopStateEvent;
				if (PopStateEventCtor) {
					page.dispatchEvent(new PopStateEventCtor('popstate', { state: entry.state }));
				} else {
					page.dispatchEvent(new Event('popstate'));
				}
				if (
					oldNativeUrl &&
					newNativeUrl &&
					fragmentOf(oldNativeUrl) !== fragmentOf(newNativeUrl)
				) {
					const HashChangeEventCtor = (
						page as unknown as { HashChangeEvent?: typeof HashChangeEvent }
					).HashChangeEvent;
					if (HashChangeEventCtor) {
						page.dispatchEvent(
							new HashChangeEventCtor('hashchange', {
								oldURL: oldNativeUrl,
								newURL: newNativeUrl,
							}),
						);
					}
				}
				return true;
			} catch {
				return false;
			} finally {
				state.replaying = false;
			}
		},
		reload: () => {
			if (control(() => frame.reload())) return;
			const url = state.lastUrl ?? state.requestedUrl;
			if (url) frame.go(url);
		},
		onChange: (cb) => {
			if (state.disposed) return;
			listeners.add(cb);
			if (state.lastUrl !== undefined) cb(state.lastUrl, lastTitle);
		},
		onError: (cb) => {
			if (!state.disposed) errorListeners.add(cb);
		},
		onIcon: (cb) => {
			if (state.disposed) return;
			iconListeners.add(cb);
			if (lastIcon !== undefined || lastIconSettled) cb(lastIcon, lastIconSettled);
		},
		dispose: () => {
			if (state.disposed) return;
			state.disposed = true;
			unregisterPrivacy();
			newTabEvents.abort();
			state.cleanupPage?.();
			state.pageHistory = undefined;
			state.pageWindow = undefined;
			state.topClient = undefined;
			state.pendingNavigation = undefined;
			untap(frame.hooks.init.pre);
			untap(frame.hooks.init.post);
			untap(frame.hooks.fetch.request);
			untap(frame.hooks.fetch.preresponse);
			untap(frame.hooks.fetch.response);
			untap(frame.hooks.error.request);
			element.removeEventListener('load', load);
			listeners.clear();
			errorListeners.clear();
			iconListeners.clear();
			lastIcon = undefined;
			state.previousDocument = undefined;
			const index = owner.frames.indexOf(frame);
			if (index !== -1) owner.frames.splice(index, 1);
			element.remove();
		},
	};
}
