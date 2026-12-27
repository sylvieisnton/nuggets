export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function pruneExpired(expirations: Map<string, number>, now: number): void {
	for (const [key, expires] of expirations) if (expires <= now) expirations.delete(key);
}

export function parseJson(raw: string): unknown {
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function errorMessageOr(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback;
}

export function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

export function parseHttpUrl(value: string): URL | undefined {
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined;
	} catch {
		return undefined;
	}
}

export function isHttpUrl(value: unknown): value is string {
	return typeof value === 'string' && parseHttpUrl(value) !== undefined;
}

export function setControlLabel(element: HTMLElement, label: string): void {
	element.title = label;
	element.setAttribute('aria-label', label);
}

export function notify(message: string): void {
	if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
	if (typeof CustomEvent !== 'function') return;
	window.dispatchEvent(new CustomEvent('notice', { detail: message }));
}

export function downloadFile(content: string, filename: string, type: string): void {
	const url = URL.createObjectURL(new Blob([content], { type }));
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function cycleFocus(elements: ArrayLike<HTMLElement>, offset: number): void {
	const count = elements.length;
	if (!count) return;
	const current = Array.prototype.indexOf.call(elements, document.activeElement);
	const next = current === -1 ? (offset > 0 ? 0 : count - 1) : (current + offset + count) % count;
	elements[next].focus();
}
