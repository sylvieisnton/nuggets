const rawTextElements = new Set(['script', 'style', 'textarea', 'title', 'xmp']);

function isTagBoundary(char: string | undefined): boolean {
	return (
		char === '/' ||
		char === '>' ||
		char === ' ' ||
		char === '\t' ||
		char === '\n' ||
		char === '\f' ||
		char === '\r'
	);
}

function findRawTextEnd(lower: string, name: string, from: number): number {
	const close = `</${name}`;
	const closesAt = (index: number) => isTagBoundary(lower[index + close.length]);
	if (name !== 'script') {
		let index = lower.indexOf(close, from);
		while (index !== -1) {
			if (closesAt(index)) return index;
			index = lower.indexOf(close, index + close.length);
		}
		return -1;
	}
	let state: 'data' | 'escaped' | 'double-escaped' = 'data';
	let index = from;
	while (index < lower.length) {
		if (state === 'data' && lower.startsWith('<!--', index)) {
			state = 'escaped';
			index += 4;
			continue;
		}
		if (state !== 'data' && lower.startsWith('-->', index)) {
			state = 'data';
			index += 3;
			continue;
		}
		if (state !== 'double-escaped' && lower.startsWith(close, index) && closesAt(index)) {
			return index;
		}
		if (
			state === 'escaped' &&
			lower.startsWith('<script', index) &&
			isTagBoundary(lower[index + 7])
		) {
			state = 'double-escaped';
			index += 7;
			continue;
		}
		if (state === 'double-escaped' && lower.startsWith(close, index) && closesAt(index)) {
			state = 'escaped';
			index += close.length;
			continue;
		}
		index++;
	}
	return -1;
}

function findTagEnd(html: string, from: number): number {
	let quote = '';
	for (let i = from; i < html.length; i++) {
		const ch = html[i]!;
		if (quote) {
			if (ch === quote) quote = '';
		} else if (ch === '"' || ch === "'") {
			quote = ch;
		} else if (ch === '>') {
			return i;
		}
	}
	return -1;
}

function readTagName(html: string, from: number): { name: string; closing: boolean } | undefined {
	let index = from;
	if (html[index] !== '<') return undefined;
	index++;
	let closing = false;
	if (html[index] === '/') {
		closing = true;
		index++;
	}
	const start = index;
	while (index < html.length && /[a-zA-Z0-9:-]/.test(html[index]!)) index++;
	if (index === start) return undefined;
	return { name: html.slice(start, index).toLowerCase(), closing };
}

function findStyleInjectionIndex(html: string): number {
	const lower = html.toLowerCase();
	let closeHead = -1;
	let openHead = -1;
	let openHtml = -1;
	let doctypeEnd = -1;
	let index = 0;
	while (index < html.length) {
		const lt = html.indexOf('<', index);
		if (lt === -1) break;
		if (html.startsWith('<!--', lt)) {
			const end = html.indexOf('-->', lt + 4);
			if (end === -1) break;
			index = end + 3;
			continue;
		}
		if (html.startsWith('<!', lt)) {
			const end = findTagEnd(html, lt + 2);
			if (end === -1) break;
			if (doctypeEnd === -1 && /^<!doctype\b/.test(lower.slice(lt, lt + 10))) {
				doctypeEnd = end + 1;
			}
			index = end + 1;
			continue;
		}
		if (html.startsWith('<?', lt)) {
			const end = html.indexOf('>', lt + 2);
			if (end === -1) break;
			index = end + 1;
			continue;
		}
		const tag = readTagName(html, lt);
		if (!tag) {
			index = lt + 1;
			continue;
		}
		const end = findTagEnd(html, lt + 1);
		if (end === -1) break;
		if (tag.name === 'head' && tag.closing && closeHead === -1) {
			closeHead = lt;
			break;
		}
		if (tag.name === 'head' && !tag.closing && openHead === -1) openHead = end + 1;
		if (tag.name === 'html' && !tag.closing && openHtml === -1) openHtml = end + 1;
		if (!tag.closing && rawTextElements.has(tag.name)) {
			const closing = findRawTextEnd(lower, tag.name, end + 1);
			if (closing === -1) break;
			const closingEnd = findTagEnd(html, closing + 2);
			if (closingEnd === -1) break;
			index = closingEnd + 1;
			continue;
		}
		index = end + 1;
	}
	if (closeHead !== -1) return closeHead;
	if (openHead !== -1) return openHead;
	if (openHtml !== -1) return openHtml;
	if (doctypeEnd !== -1) return doctypeEnd;
	return 0;
}

export function injectAdblockStyle(html: string, css: string): string {
	if (!css) return html;
	const safeCss = css.replace(/<\/style/gi, '<\\/style');
	const tag = `<style data-nuggets-adblock="true">${safeCss}</style>`;
	const index = findStyleInjectionIndex(html);
	return `${html.slice(0, index)}${tag}${html.slice(index)}`;
}
