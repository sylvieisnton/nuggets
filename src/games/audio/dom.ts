import { realmFunction } from '../../proxy/page-realm.ts';

export type AudioRoot = Document | ShadowRoot;

export type AudioScan = {
	media: HTMLMediaElement[];
	iframes: HTMLIFrameElement[];
	shadowRoots: ShadowRoot[];
};

type AudioAdded = {
	media: HTMLMediaElement[];
	iframes: HTMLIFrameElement[];
	shadowRoots: ShadowRoot[];
};

type AudioRemoved = {
	media: HTMLMediaElement[];
	iframes: HTMLIFrameElement[];
};

export type FrameAudio = {
	attachDocument(doc: Document): void;
	setVolume(volume: number): void;
	dispose(): void;
};

export function createRootScanner(win: Window) {
	return realmFunction<[Window, AudioRoot | null], AudioScan>(
		win,
		['win', 'root'],
		`const scope = root ?? win.document;
const media = [];
const iframes = [];
const shadowRoots = [];
if (!scope) return { media, iframes, shadowRoots };
for (const mediaElement of scope.querySelectorAll("audio, video")) {
	media.push(mediaElement);
}
for (const element of scope.querySelectorAll("*")) {
	if (element.tagName === "IFRAME" || element.tagName === "FRAME") {
		iframes.push(element);
	}
	if (element.shadowRoot) shadowRoots.push(element.shadowRoot);
}
return { media, iframes, shadowRoots };`,
	);
}

export function createRootObserver(win: Window) {
	return realmFunction<
		[Window, AudioRoot | null, (added: AudioAdded) => void, (removed: AudioRemoved) => void],
		MutationObserver
	>(
		win,
		['win', 'root', 'onAdded', 'onRemoved'],
		`const scope = root ?? win.document;
const collect = (nodes) => {
	const media = [];
	const iframes = [];
	const shadowRoots = [];
	for (const node of nodes) {
		if (!node || node.nodeType !== 1) continue;
		const element = node;
		if (element.tagName === "IFRAME" || element.tagName === "FRAME") {
			iframes.push(element);
		}
		if (element.matches && element.matches("audio, video")) {
			media.push(element);
		}
		if (element.shadowRoot) shadowRoots.push(element.shadowRoot);
		for (const descendant of element.querySelectorAll("*")) {
			if (descendant.tagName === "IFRAME" || descendant.tagName === "FRAME") {
				iframes.push(descendant);
			}
			if (descendant.matches && descendant.matches("audio, video")) {
				media.push(descendant);
			}
			if (descendant.shadowRoot) shadowRoots.push(descendant.shadowRoot);
		}
	}
	return { media, iframes, shadowRoots };
};
const observer = new win.MutationObserver((mutations) => {
	const added = { media: [], iframes: [], shadowRoots: [] };
	const removed = { media: [], iframes: [] };
	for (const mutation of mutations) {
		const a = collect(mutation.addedNodes);
		added.media.push(...a.media);
		added.iframes.push(...a.iframes);
		added.shadowRoots.push(...a.shadowRoots);
		const r = collect(mutation.removedNodes);
		removed.media.push(...r.media);
		removed.iframes.push(...r.iframes);
	}
	if (removed.media.length || removed.iframes.length) {
		onRemoved(removed);
	}
	if (added.media.length || added.iframes.length || added.shadowRoots.length) {
		onAdded(added);
	}
});
observer.observe(scope, { childList: true, subtree: true });
return observer;`,
	);
}
