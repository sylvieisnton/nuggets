import { allowLeave } from '../leave-guard';
import { storage } from '../../shared/storage';
import {
	cloakPanicComboKey,
	cloakPanicEnabledKey,
	cloakPanicUrlKey,
	defaultPanicCombo,
	defaultPanicUrl,
	validatePanicUrl,
	type StorageLike,
} from './model';
import { parseCombo } from './combo';

export type PanicKeyConfig = {
	enabled: boolean;
	combo?: string;
	url?: string;
};

export function readPanicKeyConfig(source: StorageLike = storage): PanicKeyConfig {
	const combo = parseCombo(source[cloakPanicComboKey] ?? defaultPanicCombo);
	const rawUrl = source[cloakPanicUrlKey] ?? defaultPanicUrl;
	const url = typeof rawUrl === 'string' ? validatePanicUrl(rawUrl) : undefined;
	return {
		enabled: source[cloakPanicEnabledKey] !== 'off',
		combo,
		url,
	};
}

export function silenceMedia(root?: Document): number {
	const start = root ?? (typeof document === 'undefined' ? undefined : document);
	if (!start) return 0;
	const visited = new Set<Document>();
	const walk = (doc: Document): number => {
		if (visited.has(doc)) return 0;
		visited.add(doc);
		let count = 0;
		const silence = (element: Element) => {
			const media = element as HTMLMediaElement;
			try {
				media.pause();
			} catch {}
			try {
				media.muted = true;
			} catch {}
			count += 1;
		};
		let mediaElements: Element[] = [];
		try {
			mediaElements = Array.from(doc.querySelectorAll('audio, video'));
		} catch {}
		for (const media of mediaElements) silence(media);
		let elements: Element[] = [];
		try {
			elements = Array.from(doc.querySelectorAll('*'));
		} catch {}
		for (const element of elements) {
			const shadow = (element as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
			if (shadow) {
				let shadowMedia: Element[] = [];
				try {
					shadowMedia = Array.from(shadow.querySelectorAll('audio, video'));
				} catch {}
				for (const media of shadowMedia) silence(media);
			}
			if (element.tagName !== 'IFRAME' && element.tagName !== 'FRAME') continue;
			try {
				const child = (element as HTMLIFrameElement).contentDocument;
				if (child) count += walk(child);
			} catch {}
		}
		return count;
	};
	return walk(start);
}

export function leaveTo(url: string, win: Window = window): void {
	let target = win;
	try {
		if (win.top && win.top !== win && win.top.location.href) target = win.top;
	} catch {}
	target.location.replace(url);
}

export type PanicActionOptions = {
	silence?: () => void;
	replace?: (url: string) => void;
};

export function triggerPanic(config: PanicKeyConfig, options: PanicActionOptions = {}): boolean {
	if (!config.enabled || !config.combo || !config.url) return false;
	const url = validatePanicUrl(config.url);
	if (!url) return false;
	try {
		options.silence?.();
	} catch {}
	allowLeave();
	if (typeof document !== 'undefined') {
		for (const frame of document.querySelectorAll?.('iframe') ?? []) frame.remove();
	}
	try {
		if (options.replace) options.replace(url);
		else leaveTo(url);
		return true;
	} catch {
		return false;
	}
}
