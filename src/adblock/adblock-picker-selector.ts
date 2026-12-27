const htmlNamespace = 'http://www.w3.org/1999/xhtml';

export type SelectorElement = {
	nodeType?: number;
	tagName?: string;
	localName?: string;
	nodeName?: string;
	namespaceURI?: string;
	id?: string;
	className?: string;
	classList?: ArrayLike<string>;
	parentElement?: SelectorElement | null;
	children?: ArrayLike<SelectorElement>;
	ownerDocument?: QueryableDocument | null;
	getAttribute?: (name: string) => string | null;
	hasAttribute?: (name: string) => boolean;
	getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
};

type QueryableDocument = {
	querySelectorAll?: (selector: string) => ArrayLike<unknown>;
};

function hexEscape(code: number): string {
	return `\\${code.toString(16)} `;
}

export function escapeCssIdentifier(value: string): string {
	const input = typeof value === 'string' ? value : String(value ?? '');
	if (!input) return '';
	let result = '';
	for (let index = 0; index < input.length; index++) {
		const code = input.charCodeAt(index);
		if (code === 0) {
			result += '\uFFFD';
			continue;
		}
		if ((code >= 0x1 && code <= 0x1f) || code === 0x7f) {
			result += hexEscape(code);
			continue;
		}
		if (index === 0 && code >= 0x30 && code <= 0x39) {
			result += hexEscape(code);
			continue;
		}
		if (index === 1 && code >= 0x30 && code <= 0x39 && input.charCodeAt(0) === 0x2d) {
			result += hexEscape(code);
			continue;
		}
		if (index === 0 && code === 0x2d && input.length === 1) {
			result += '\\-';
			continue;
		}
		const isIdentifierChar =
			code === 0x2d ||
			code === 0x5f ||
			(code >= 0x30 && code <= 0x39) ||
			(code >= 0x41 && code <= 0x5a) ||
			(code >= 0x61 && code <= 0x7a) ||
			code >= 0x80;
		result += isIdentifierChar ? input.charAt(index) : `\\${input.charAt(index)}`;
	}
	return result;
}

function tagNameOf(element: SelectorElement): string {
	const raw = element.tagName ?? element.localName ?? element.nodeName ?? '';
	if (!raw) return '';
	if (element.namespaceURI && element.namespaceURI !== htmlNamespace) {
		return String(element.localName ?? raw);
	}
	return String(raw).toLowerCase();
}

function idOf(element: SelectorElement): string {
	if (typeof element.id === 'string' && element.id) return element.id;
	if (typeof element.getAttribute === 'function') {
		const id = element.getAttribute('id');
		if (id) return id;
	}
	return '';
}

function classesOf(element: SelectorElement): string[] {
	const classList = element.classList;
	if (classList && typeof classList === 'object') {
		try {
			const list = Array.from(classList).filter(
				(name) => typeof name === 'string' && name.length > 0,
			);
			if (list.length) return list;
		} catch {}
	}
	if (typeof element.className === 'string') {
		return element.className.split(/\s+/).filter(Boolean);
	}
	return [];
}

function isUniqueSelector(doc: QueryableDocument | null | undefined, selector: string): boolean {
	if (!doc || typeof doc.querySelectorAll !== 'function') return false;
	try {
		const matches = doc.querySelectorAll(selector);
		return Boolean(matches) && matches.length === 1;
	} catch {
		return false;
	}
}

function sameTagSiblings(element: SelectorElement): { index: number; total: number } {
	const children = element.parentElement?.children;
	if (!children) return { index: 1, total: 1 };
	const tag = tagNameOf(element);
	let index = 0;
	let total = 0;
	try {
		for (const child of Array.from(children)) {
			if (tagNameOf(child) !== tag) continue;
			total++;
			if (child === element) index = total;
		}
	} catch {
		return { index: 1, total: 1 };
	}
	if (!total) return { index: 1, total: 1 };
	return { index: index || 1, total };
}

export function cssSelectorForElement(element: Element): string {
	if (!element) return '';
	const node = element as unknown as SelectorElement;
	const doc = node.ownerDocument ?? null;
	const tag = tagNameOf(node);
	const id = idOf(node);
	if (id) {
		const idSelector = `#${escapeCssIdentifier(id)}`;
		if (
			!doc ||
			typeof doc.querySelectorAll !== 'function' ||
			isUniqueSelector(doc, idSelector)
		) {
			return idSelector;
		}
	}
	const classes = classesOf(node).slice(0, 2).map(escapeCssIdentifier);
	if (tag && classes.length) {
		const candidate = `${tag}.${classes.join('.')}`;
		if (isUniqueSelector(doc, candidate)) return candidate;
	}
	const parts: string[] = [];
	let current: SelectorElement | null = node;
	let guard = 0;
	while (current && guard++ < 1000) {
		const currentTag = tagNameOf(current);
		const currentId = idOf(current);
		if (currentId) {
			const idSelector = `#${escapeCssIdentifier(currentId)}`;
			if (isUniqueSelector(doc, idSelector)) {
				parts.unshift(idSelector);
				break;
			}
		}
		let part = currentTag || '*';
		const siblings = sameTagSiblings(current);
		if (siblings.total > 1) part += `:nth-of-type(${siblings.index})`;
		parts.unshift(part);
		if (currentTag === 'body' || currentTag === 'html') break;
		current = current.parentElement ?? null;
	}
	return parts.join(' > ');
}
