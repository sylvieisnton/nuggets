export function safeHttpUrl(value: string | null | undefined): string | undefined {
	if (typeof value !== 'string' || !value.trim()) return undefined;
	try {
		const url = new URL(value.trim());
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
		if (!url.hostname) return undefined;
		return url.href;
	} catch {
		return undefined;
	}
}

export function normalizeOrigin(value: string | undefined): string | undefined {
	if (!value) return undefined;
	try {
		const url = new URL(value);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
		return url.origin;
	} catch {
		return undefined;
	}
}

import { proxyTargetPattern } from '../../shared/routes.ts';

const proxiedPathPattern = proxyTargetPattern();

function proxiedTarget(href: string, base: string): string | undefined {
	let url: URL;
	try {
		url = new URL(href, base);
	} catch {
		return undefined;
	}
	const match = proxiedPathPattern.exec(url.pathname);
	if (!match) return undefined;
	let target: string;
	try {
		target = decodeURIComponent(match[1]);
	} catch {
		return undefined;
	}
	return safeHttpUrl(target);
}

export function resolveReaderLink(
	href: string | null | undefined,
	pageUrl: string,
	appOrigin?: string,
): string | undefined {
	if (typeof href !== 'string') return undefined;
	const trimmed = href.trim();
	if (!trimmed || trimmed.startsWith('#')) return undefined;
	const origin = normalizeOrigin(appOrigin);
	if (origin) {
		const target = proxiedTarget(trimmed, origin);
		if (target) return target;
		try {
			const url = new URL(trimmed, origin);
			if (url.origin === origin && proxiedPathPattern.test(url.pathname)) return undefined;
		} catch {
			return undefined;
		}
	}
	const base = safeHttpUrl(pageUrl);
	if (!base) return undefined;
	try {
		const url = new URL(trimmed, base);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
		if (!url.hostname) return undefined;
		return url.href;
	} catch {
		return undefined;
	}
}

export function resolveReaderImageTarget(
	src: string | null | undefined,
	pageUrl: string,
	appOrigin?: string,
): string | undefined {
	return resolveReaderLink(src, pageUrl, appOrigin);
}

export function safeReaderImageSrc(
	src: string | null | undefined,
	appOrigin: string,
): string | undefined {
	if (typeof src !== 'string') return undefined;
	const trimmed = src.trim();
	if (!trimmed) return undefined;
	const origin = normalizeOrigin(appOrigin);
	if (!origin) return undefined;
	let url: URL;
	try {
		url = new URL(trimmed, origin);
	} catch {
		return undefined;
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
	if (url.origin !== origin) return undefined;
	if (!proxiedPathPattern.test(url.pathname)) return undefined;
	if (!proxiedTarget(trimmed, origin)) return undefined;
	return url.href;
}

export function safeReaderLinkHref(
	href: string | null | undefined,
	appOrigin: string,
): string | undefined {
	return safeReaderImageSrc(href, appOrigin);
}
