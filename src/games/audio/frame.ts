import {
	createRootObserver,
	createRootScanner,
	type AudioRoot,
	type AudioScan,
	type FrameAudio,
} from './dom';
import { createAudioContextTracker } from './context';
import { createMediaTracker, mediaEvents, mediaSelector } from './media';

type FrameAudioContext = {
	readonly win: Window;
	readonly getVolume: () => number;
	readonly setFramePlaying: (win: Window, isPlaying: boolean) => void;
	readonly disposeFrame: (win: Window) => void;
	readonly attachWindow: (win: Window) => void;
};

export function installFrameAudio(ctx: FrameAudioContext): FrameAudio {
	const { win } = ctx;
	let currentDocument: Document | undefined;
	const roots = new Set<AudioRoot>();
	const cleanups: (() => void)[] = [];
	const attachedFrames = new WeakSet<HTMLIFrameElement>();
	const iframeCleanups = new Map<HTMLIFrameElement, () => void>();
	let framePlaying = false;

	function readDocument(): Document | undefined {
		try {
			return win.document;
		} catch {
			return undefined;
		}
	}

	function reportFrameActivity() {
		const next = media.isPlaying() || contexts.isActive();
		if (next === framePlaying) return;
		framePlaying = next;
		ctx.setFramePlaying(win, next);
	}

	const media = createMediaTracker(win, ctx.getVolume, cleanups, reportFrameActivity);
	const contexts = createAudioContextTracker(
		win,
		ctx.getVolume,
		cleanups,
		readDocument,
		() => currentDocument,
		reportFrameActivity,
	);
	const scanRoot = createRootScanner(win);
	const observeRoot = createRootObserver(win);

	function patchAudioConstructor() {
		const target = win as unknown as Record<string, unknown>;
		const original = target.Audio;
		if (typeof original !== 'function') return;
		const Wrapped = function (src?: string) {
			const element = Reflect.construct(
				original,
				src === undefined ? [] : [src],
			) as HTMLAudioElement;
			media.apply(element);
			return element;
		};
		Wrapped.prototype = (original as typeof Audio).prototype;
		Object.setPrototypeOf(Wrapped, original);
		try {
			target.Audio = Wrapped;
			cleanups.push(() => {
				if (readDocument() !== currentDocument) return;
				if (target.Audio === Wrapped) target.Audio = original;
			});
		} catch {}
	}

	function detachIframe(iframe: HTMLIFrameElement) {
		const cleanup = iframeCleanups.get(iframe);
		if (cleanup) {
			iframeCleanups.delete(iframe);
			try {
				cleanup();
			} catch {}
		}
		attachedFrames.delete(iframe);
		let childWindow: Window | null = null;
		try {
			childWindow = iframe.contentWindow;
		} catch {}
		if (childWindow) ctx.disposeFrame(childWindow);
	}

	function attachIframe(iframe: HTMLIFrameElement) {
		if (attachedFrames.has(iframe)) return;
		attachedFrames.add(iframe);
		const connect = () => {
			let childWindow: Window | null;
			let childDocument: Document | null;
			try {
				childWindow = iframe.contentWindow;
				childDocument = iframe.contentDocument;
			} catch {
				return;
			}
			if (!childWindow || !childDocument) return;
			ctx.attachWindow(childWindow);
		};
		iframe.addEventListener('load', connect);
		iframeCleanups.set(iframe, () => iframe.removeEventListener('load', connect));
		connect();
	}

	function attachRoot(root: AudioRoot, isDocument = false) {
		if (roots.has(root)) return;
		roots.add(root);
		const scope = isDocument ? null : root;
		let scanned: AudioScan;
		try {
			scanned = scanRoot(win, scope);
		} catch {
			scanned = { media: [], iframes: [], shadowRoots: [] };
		}
		for (const mediaElement of scanned.media) media.apply(mediaElement);
		for (const iframe of scanned.iframes) attachIframe(iframe);
		for (const shadowRoot of scanned.shadowRoots) attachRoot(shadowRoot);
		let observer: MutationObserver | undefined;
		try {
			observer = observeRoot(
				win,
				scope,
				(added) => {
					for (const mediaElement of added.media) media.apply(mediaElement);
					for (const iframe of added.iframes) attachIframe(iframe);
					for (const shadowRoot of added.shadowRoots) attachRoot(shadowRoot);
				},
				(removed) => {
					for (const mediaElement of removed.media) media.remove(mediaElement);
					for (const iframe of removed.iframes) detachIframe(iframe);
					media.refresh();
				},
			);
		} catch {}
		const onMediaEvent = (event: Event) => {
			const target = event.target as Element | null;
			if (target && target.matches?.(mediaSelector)) media.apply(target as HTMLMediaElement);
			media.refresh();
		};
		for (const type of mediaEvents) root.addEventListener(type, onMediaEvent, true);
		cleanups.push(() => {
			observer?.disconnect();
			for (const type of mediaEvents) root.removeEventListener(type, onMediaEvent, true);
			roots.delete(root);
		});
	}

	function teardown() {
		for (const iframe of [...iframeCleanups.keys()]) detachIframe(iframe);
		for (const cleanup of cleanups.splice(0).reverse()) {
			try {
				cleanup();
			} catch {}
		}
		roots.clear();
		media.clear();
		contexts.clearActive();
		reportFrameActivity();
		contexts.clearGains();
		media.resetNativeHandles();
		currentDocument = undefined;
	}

	return {
		attachDocument(doc: Document) {
			if (doc === currentDocument) return;
			teardown();
			currentDocument = doc;
			media.patchPrototypes();
			patchAudioConstructor();
			contexts.patchConstructor('AudioContext');
			contexts.patchConstructor('webkitAudioContext');
			attachRoot(doc, true);
		},
		setVolume(next: number) {
			for (const mediaElement of media.media) media.apply(mediaElement);
			for (const gain of contexts.gains) {
				try {
					gain.gain.value = next;
				} catch {}
			}
		},
		dispose() {
			teardown();
		},
	};
}
