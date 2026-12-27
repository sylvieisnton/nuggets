import { HTML_REWRITTEN_HEADER, SANDBOX_CSP, SANDBOXED_DESTINATIONS } from './constants.ts';

function isSandboxedNavigation(request: Request): boolean {
	if (request.mode === 'navigate') return true;
	return SANDBOXED_DESTINATIONS.has(request.destination);
}

function isHtmlContentType(contentType: string | null): boolean {
	if (!contentType) return false;
	return contentType.split(';')[0]?.trim().toLowerCase() === 'text/html';
}

export function withNavigationSandbox(response: Response, request: Request): Response {
	if (!response || response.type === 'error' || response.status === 0) {
		return response;
	}
	const navigation = isSandboxedNavigation(request);
	if (!navigation && !response.headers.has(HTML_REWRITTEN_HEADER)) {
		return response;
	}
	const headers = new Headers(response.headers);
	const htmlRewritten =
		headers.get(HTML_REWRITTEN_HEADER) === '1' &&
		isHtmlContentType(headers.get('content-type'));
	headers.delete(HTML_REWRITTEN_HEADER);
	const pdf = /^application\/pdf\s*(;|$)/i.test(headers.get('content-type') ?? '');
	if (navigation && !htmlRewritten) {
		if (pdf) headers.set('content-type', 'application/pdf');
		else headers.append('Content-Security-Policy', SANDBOX_CSP);
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}
