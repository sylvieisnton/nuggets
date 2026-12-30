const convertibleMimeTypes = new Set(['', 'text/plain', 'application/octet-stream']);
const htmlContentType = 'text/html; charset=utf-8';

function isGnMathPage(url: URL): boolean {
	return (
		url.hostname.toLowerCase() === 'raw.githubusercontent.com' &&
		url.pathname.startsWith('/gn-math/html/')
	);
}

function isHtmlLikeUrl(url: URL): boolean {
	return /\.html?(?:$|[-._])/i.test(url.pathname) || isGnMathPage(url);
}

export function shouldTreatAsHtml(url: URL, contentType: string | null): boolean {
	const mime = (contentType ?? '').split(';')[0].trim().toLowerCase();
	if (!convertibleMimeTypes.has(mime)) return false;
	return isHtmlLikeUrl(url);
}

export function normalizeHtmlContentType(
	headers: {
		get(name: string): string | null;
		set(name: string, value: string): void;
	},
	rawHeaders?: [string, string][] | null,
): void {
	headers.set('content-type', htmlContentType);
	if (!rawHeaders) return;
	let replaced = false;
	for (const header of rawHeaders) {
		if (header[0].toLowerCase() !== 'content-type') continue;
		header[1] = htmlContentType;
		replaced = true;
	}
	if (!replaced) rawHeaders.push(['content-type', htmlContentType]);
}

export function removeGameSandboxPolicy(
	url: URL,
	headers: { delete(name: string): void },
	rawHeaders?: [string, string][] | null,
): void {
	if (!isGnMathPage(url)) return;
	headers.delete('content-security-policy');
	if (!rawHeaders) return;
	for (let i = rawHeaders.length - 1; i >= 0; i--) {
		if (rawHeaders[i][0].toLowerCase() === 'content-security-policy') rawHeaders.splice(i, 1);
	}
}
