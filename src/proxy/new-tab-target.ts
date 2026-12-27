import type { ScramjetClient } from '@mercuryworkshop/scramjet';

type LinkTrigger = {
	target?: unknown;
	button?: number;
	ctrlKey?: boolean;
	metaKey?: boolean;
	shiftKey?: boolean;
	altKey?: boolean;
	defaultPrevented?: boolean;
	download?: boolean;
};

export function isBlankTarget(target: unknown): boolean {
	return typeof target === 'string' && target.toLowerCase() === '_blank';
}

export function shouldOpenNewTab({
	target,
	button = 0,
	ctrlKey,
	metaKey,
	shiftKey,
	altKey,
	defaultPrevented,
	download,
}: LinkTrigger): boolean {
	if (defaultPrevented || download || altKey) return false;
	return (
		button === 1 ||
		(button === 0 && Boolean(ctrlKey || metaKey || shiftKey || isBlankTarget(target)))
	);
}

export function shouldCaptureWindowOpen(target: unknown): boolean {
	if (typeof target !== 'string') return true;
	switch (target.toLowerCase()) {
		case '_self':
		case '_parent':
		case '_top':
		case '_unfencedtop':
			return false;
		default:
			return true;
	}
}

function httpUrl(input: string, base?: string): URL | undefined {
	const url = URL.parse(input, base);
	if (url?.protocol === 'http:' || url?.protocol === 'https:') return url;
}

export function isBlankDocument(href: string | null | undefined): boolean {
	return typeof href === 'string' && href.trim().toLowerCase() === 'about:blank';
}

export function resolveNewTabUrl(
	href: string | null | undefined,
	base: string,
): string | undefined {
	return href == null ? undefined : httpUrl(href, base)?.href;
}

export function formActionUrl(
	action: string | null | undefined,
	base: string,
	current: string,
): URL | undefined {
	return action ? httpUrl(action, base) : httpUrl(current);
}

export function withFormQuery(url: URL, parameters: URLSearchParams): string {
	url.search = parameters.toString();
	return url.href;
}

export function formGetUrl(
	action: string | null | undefined,
	base: string,
	current: string,
	parameters: URLSearchParams,
): string | undefined {
	const url = formActionUrl(action, base, current);
	return url && withFormQuery(url, parameters);
}

export function formParameters(
	FormData: typeof globalThis.FormData,
	form: HTMLFormElement,
	submitter: HTMLElement | null,
): URLSearchParams {
	let data: FormData;
	try {
		data = new FormData(form, submitter);
	} catch {
		data = new FormData(form);
	}
	const parameters = new URLSearchParams();
	for (const [name, value] of data) {
		parameters.append(name, typeof value === 'string' ? value : value.name);
	}
	return parameters;
}

export function isForm(node: unknown): node is HTMLFormElement {
	return (node as HTMLFormElement | null)?.localName === 'form';
}

export function hasNamedWindow(client: ScramjetClient, target: string): boolean {
	if (!target) return false;
	const seen = new Set<object>();
	const visit = (window: Window): boolean => {
		if (!window || typeof window !== 'object' || seen.has(window)) return false;
		seen.add(window);
		try {
			if (window.name === target) return true;
		} catch {}
		let frames: ArrayLike<Window> | undefined;
		try {
			frames = window.frames as unknown as ArrayLike<Window>;
		} catch {
			return false;
		}
		if (!frames) return false;
		let length = 0;
		try {
			length = frames.length;
		} catch {
			return false;
		}
		for (let index = 0; index < length; index++) {
			try {
				if (visit(frames[index])) return true;
			} catch {}
		}
		return false;
	};
	try {
		return visit(client.topmostClient().global as unknown as Window);
	} catch {
		return false;
	}
}
