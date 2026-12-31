export function navigationUrl(input: string): string {
	const url = new URL(input);
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new TypeError('Only HTTP and HTTPS URLs can be proxied.');
	}
	return url.href;
}

import { proxyTargetPattern } from '../shared/routes.ts';

export function unproxiedUrl(input: string): string {
	try {
		const url = new URL(input);
		const match = proxyTargetPattern().exec(url.pathname);
		if (!match) return input;
		const target = decodeURIComponent(match[1]);
		return /^https?:\/\//i.test(target) ? target : input;
	} catch {
		return input;
	}
}
