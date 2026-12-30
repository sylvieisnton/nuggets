import type { ProxyCtx, ScramjetClient } from '@mercuryworkshop/scramjet';
import type { Frame, ManagedPlugin } from '@mercuryworkshop/scramjet-controller';
import { afterParsed, watchPageIcon } from '../favicon.ts';
import { PageHistory, type NavigationKind } from '../history.ts';
import { captureClientNewTabs } from '../new-tab.ts';
import { historyLength, historyState, pageNavigation } from './navigation.ts';
import type { NavigationLike } from './types.ts';

export type FrameSessionState = {
	disposed: boolean;
	lastUrl: string | undefined;
	previousDocument: Document | null | undefined;
	traversalRequested: boolean;
	documentKind: NavigationKind;
	pageHistory: PageHistory | undefined;
	pageWindow: Window | undefined;
	topClient: ScramjetClient | undefined;
	pendingNavigation: NavigationLike | undefined;
	replaying: boolean;
	iconDocument: Document | undefined;
	cleanupPage: (() => void) | undefined;
};

type FrameSessionInit = {
	frame: Frame;
	element: HTMLIFrameElement;
	hooks: ManagedPlugin;
	newTabSignal: AbortSignal;
	onFrame?: (window: Window) => void;
	onNewTab?: (url: string) => void;
	untap(hook: unknown): void;
	state: FrameSessionState;
	notify(url: string, title: string | undefined, kind?: NavigationKind, force?: boolean): void;
	notifyIcon(src: string | undefined, settled?: boolean): void;
};

export function registerPageSession({
	frame,
	element,
	hooks,
	newTabSignal,
	onFrame,
	onNewTab,
	untap,
	state,
	notify,
	notifyIcon,
}: FrameSessionInit): void {
	hooks.tap(frame.hooks.init.pre, ({ window: page, isTopLevel }) => {
		state.pendingNavigation = isTopLevel ? pageNavigation(page) : undefined;
	});

	hooks.tap(frame.hooks.init.post, ({ window: page, client, isTopLevel }) => {
		const navigationApi = state.pendingNavigation;
		state.pendingNavigation = undefined;
		if (state.disposed) return;
		try {
			onFrame?.(page);
		} catch {}
		if (onNewTab) captureClientNewTabs(client, page, onNewTab, newTabSignal);
		if (!isTopLevel) return;
		const doc = page.document;
		const history = new PageHistory(client.url.href, historyState(page), historyLength(page));
		state.cleanupPage?.();
		state.iconDocument = doc;
		state.pageWindow = page;
		state.pageHistory = history;
		state.topClient = client;
		if (state.traversalRequested) {
			state.traversalRequested = false;
			state.documentKind = 'traverse';
		} else {
			state.documentKind = 'navigate';
			try {
				const entry = page.performance?.getEntriesByType?.('navigation')?.at(0) as
					PerformanceNavigationTiming | undefined;
				if (entry?.type === 'back_forward') state.documentKind = 'traverse';
			} catch {}
		}
		const icon = watchPageIcon(
			doc,
			client,
			(src) => {
				if (state.iconDocument === doc && element.contentDocument === doc) {
					notifyIcon(src);
				}
			},
			() => {
				if (state.iconDocument === doc && element.contentDocument === doc) {
					notifyIcon(undefined, true);
				}
			},
		);
		const update = (kind: NavigationKind = state.documentKind) => {
			const url = client.url.href;
			if (doc === state.previousDocument) {
				if (url === state.lastUrl) return;
				state.previousDocument = undefined;
			}
			if (url !== state.lastUrl) icon.update();
			notify(url, doc.title || undefined, kind);
		};
		const updateLocation = (kind: NavigationKind) => {
			update(kind);
			icon.update();
		};
		const observer = new MutationObserver(() => {
			if (doc !== state.previousDocument) update();
		});
		const events = new AbortController();
		const navigation = client.hooks.lifecycle.navigate;
		let lastNavigationType: string | null | undefined;
		const onNavigationEntryChange = (event: { navigationType?: string | null }) => {
			lastNavigationType = event.navigationType ?? null;
		};
		if (navigationApi) {
			try {
				navigationApi.addEventListener('currententrychange', onNavigationEntryChange);
			} catch {}
		}
		const observe = () => {
			if (doc.head) {
				observer.observe(doc.head, {
					subtree: true,
					childList: true,
					characterData: true,
				});
			}
			icon.observe();
		};
		state.cleanupPage = () => {
			observer.disconnect();
			icon.disconnect();
			state.iconDocument = undefined;
			events.abort();
			untap(navigation);
			if (navigationApi) {
				try {
					navigationApi.removeEventListener(
						'currententrychange',
						onNavigationEntryChange,
					);
				} catch {}
			}
			if (state.pageHistory === history) {
				state.pageHistory = undefined;
				state.pageWindow = undefined;
			}
			if (state.topClient === client) state.topClient = undefined;
			state.cleanupPage = undefined;
		};
		page.addEventListener(
			'pagehide',
			({ persisted }: PageTransitionEvent) => {
				if (persisted) {
					observer.disconnect();
					icon.disconnect();
				} else state.cleanupPage?.();
			},
			{ signal: events.signal },
		);
		page.addEventListener(
			'pageshow',
			(event: PageTransitionEvent) => {
				observe();
				if (event.persisted) {
					history.pop({
						url: client.url.href,
						state: historyState(page),
						length: historyLength(page),
						requested: true,
					});
				}
				update(event.persisted ? 'traverse' : state.documentKind);
			},
			{ signal: events.signal },
		);
		const handleLocationChange = () => {
			if (state.replaying) {
				updateLocation('traverse');
				return;
			}
			const requested = state.traversalRequested;
			state.traversalRequested = false;
			const result = history.pop({
				url: client.url.href,
				state: historyState(page),
				length: historyLength(page),
				requested,
				navigationType: lastNavigationType,
			});
			lastNavigationType = undefined;
			if (!result.changed) return;
			updateLocation(result.kind);
		};
		page.addEventListener('hashchange', handleLocationChange, {
			signal: events.signal,
		});
		page.addEventListener('popstate', handleLocationChange, {
			signal: events.signal,
		});
		doc.addEventListener('DOMContentLoaded', icon.update, {
			once: true,
			signal: events.signal,
		});
		let replacing = false;
		try {
			client.Proxy('History.prototype.pushState', {
				apply(ctx: ProxyCtx) {
					const result = ctx.call();
					lastNavigationType = undefined;
					history.push(client.url.href, historyState(page), historyLength(page));
					return result;
				},
			});
			client.Proxy('History.prototype.replaceState', {
				apply(ctx: ProxyCtx) {
					replacing = true;
					try {
						const result = ctx.call();
						lastNavigationType = undefined;
						if (!state.replaying) {
							history.replace(
								client.url.href,
								historyState(page),
								historyLength(page),
							);
						}
						return result;
					} finally {
						replacing = false;
					}
				},
			});
			client.Proxy('History.prototype.back', {
				apply(ctx: ProxyCtx) {
					state.traversalRequested = true;
					return ctx.call();
				},
			});
			client.Proxy('History.prototype.forward', {
				apply(ctx: ProxyCtx) {
					state.traversalRequested = true;
					return ctx.call();
				},
			});
			client.Proxy('History.prototype.go', {
				apply(ctx: ProxyCtx) {
					if (Number(ctx.args[0] ?? 0) !== 0) state.traversalRequested = true;
					return ctx.call();
				},
			});
		} catch {}
		hooks.tap(navigation, ({ type }) => {
			if (type === 'history' && !state.replaying)
				updateLocation(replacing ? 'replace' : 'navigate');
		});
		afterParsed(
			doc,
			() => {
				if (state.iconDocument === doc) observe();
			},
			{ signal: events.signal },
		);
		notifyIcon(undefined);
		state.previousDocument = undefined;
		notify(client.url.href, doc.title || undefined, state.documentKind, true);
	});
}
