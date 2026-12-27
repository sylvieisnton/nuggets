export const findHighlightName = 'nuggets-find';
export const findCurrentHighlightName = 'nuggets-find-current';
export const maxFindMatches = 1000;
const maxDomFindMatches = 500;

type FindMatch = { start: number; end: number };

export const findHighlightStyle = `::highlight(${findHighlightName}) {
	background-color: #ffd666;
	color: #1a1408;
}
::highlight(${findCurrentHighlightName}) {
	background-color: #ff9362;
	color: #17121a;
}`;

const documentNodeType = 9;
const elementNodeType = 1;
const textNodeFilter = 4;

const ignoredSelector = 'script, style, noscript, textarea, template, [data-nuggets-find-ignore]';

function foldChar(char: string): string {
	return char === 'İ' ? 'i' : char.toLowerCase();
}

function foldCase(text: string): string {
	let folded = '';
	for (let index = 0; index < text.length; index++) {
		folded += foldChar(text[index]);
	}
	return folded;
}

function foldCaseWithOffsets(text: string): { folded: string; offsets: number[] } {
	let folded = '';
	const offsets: number[] = [];
	for (let index = 0; index < text.length; index++) {
		const lower = foldChar(text[index]);
		folded += lower;
		for (let i = 0; i < lower.length; i++) offsets.push(index);
	}
	return { folded, offsets };
}

export function findMatchRanges(text: string, query: string, limit = maxFindMatches): FindMatch[] {
	if (!text || !query || limit <= 0) return [];
	const { folded: haystack, offsets } = foldCaseWithOffsets(text);
	const needle = foldCase(query);
	if (!needle) return [];
	const matches: FindMatch[] = [];
	let from = 0;
	while (matches.length < limit) {
		const start = haystack.indexOf(needle, from);
		if (start === -1) break;
		const end = start + needle.length;
		matches.push({
			start: offsets[start],
			end: offsets[end - 1] + 1,
		});
		from = end;
	}
	return matches;
}

function isDocumentNode(root: Document | HTMLElement): root is Document {
	return root.nodeType === documentNodeType;
}

export function documentFor(root: Document | HTMLElement): Document {
	return isDocumentNode(root) ? root : (root.ownerDocument ?? document);
}

function startNodeFor(root: Document | HTMLElement): Node | null {
	if (isDocumentNode(root)) return root.body ?? root.documentElement;
	return root;
}

export function collectTextMatches(
	root: Document | HTMLElement,
	query: string,
	limit = maxDomFindMatches,
): Range[] {
	if (!query || limit <= 0) return [];
	const start = startNodeFor(root);
	if (!start) return [];
	const doc = documentFor(root);
	const walker = doc.createTreeWalker(start, textNodeFilter);
	const ranges: Range[] = [];
	let node = walker.nextNode();
	while (node) {
		const parent = node.parentElement;
		const data = node.nodeValue ?? '';
		if (parent && data && !parent.closest(ignoredSelector)) {
			const matches = findMatchRanges(data, query, limit - ranges.length);
			for (const match of matches) {
				const range = doc.createRange();
				range.setStart(node, match.start);
				range.setEnd(node, match.end);
				ranges.push(range);
				if (ranges.length >= limit) return ranges;
			}
		}
		node = walker.nextNode();
	}
	return ranges;
}

type HighlightRegistryLike = {
	set(name: string, value: unknown): unknown;
	delete(name: string): boolean;
};

type HighlightConstructor = new (...ranges: Range[]) => unknown;

type HighlightEnvironment = {
	registry: HighlightRegistryLike;
	create: (...ranges: Range[]) => unknown;
};

function highlightEnvironment(doc: Document): HighlightEnvironment | undefined {
	const win = doc.defaultView as
		| (Window & {
				CSS?: { highlights?: HighlightRegistryLike };
				Highlight?: HighlightConstructor;
		  })
		| null;
	const css =
		win?.CSS ??
		(typeof CSS !== 'undefined'
			? (CSS as unknown as { highlights?: HighlightRegistryLike })
			: undefined);
	const HighlightClass =
		win?.Highlight ??
		(typeof Highlight !== 'undefined'
			? (Highlight as unknown as HighlightConstructor)
			: undefined);
	const registry = css?.highlights;
	if (
		!registry ||
		typeof registry.set !== 'function' ||
		typeof registry.delete !== 'function' ||
		typeof HighlightClass !== 'function'
	)
		return undefined;
	return {
		registry,
		create: (...ranges: Range[]) => new HighlightClass(...ranges),
	};
}

type InjectedFindStyle = { sheet?: CSSStyleSheet; style?: HTMLStyleElement };

const injectedStyles = new Map<Document, InjectedFindStyle>();
const highlightedDocs = new Set<Document>();
const fallbackDocs = new Set<Document>();

function injectHighlightStyle(doc: Document): void {
	if (injectedStyles.has(doc)) return;
	const win = doc.defaultView as (Window & { CSSStyleSheet?: typeof CSSStyleSheet }) | null;
	const Sheet =
		win?.CSSStyleSheet ?? (typeof CSSStyleSheet !== 'undefined' ? CSSStyleSheet : undefined);
	if (Sheet && 'adoptedStyleSheets' in doc) {
		try {
			const sheet = new Sheet();
			sheet.replaceSync(findHighlightStyle);
			doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
			injectedStyles.set(doc, { sheet });
			return;
		} catch {}
	}
	try {
		const style = doc.createElement('style');
		style.setAttribute('data-nuggets-find-style', '');
		style.textContent = findHighlightStyle;
		(doc.head ?? doc.documentElement)?.append(style);
		injectedStyles.set(doc, { style });
	} catch {}
}

function removeHighlightStyle(doc: Document, record: InjectedFindStyle): void {
	if (record.sheet) {
		try {
			doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(
				(sheet) => sheet !== record.sheet,
			);
		} catch {}
	}
	try {
		record.style?.remove();
	} catch {}
}

function selectFallback(doc: Document, ranges: readonly Range[], currentIndex: number): void {
	fallbackDocs.add(doc);
	try {
		const selection = doc.defaultView?.getSelection();
		if (!selection) return;
		selection.removeAllRanges();
		const range = ranges[currentIndex];
		if (range) selection.addRange(range);
	} catch {}
}

function clearFallbackSelection(doc: Document): void {
	if (!fallbackDocs.has(doc)) return;
	fallbackDocs.delete(doc);
	try {
		doc.defaultView?.getSelection()?.removeAllRanges();
	} catch {}
}

export function applyFindHighlights(
	doc: Document,
	ranges: readonly Range[],
	currentIndex = 0,
): boolean {
	const environment = highlightEnvironment(doc);
	if (!environment) {
		selectFallback(doc, ranges, currentIndex);
		return false;
	}
	injectHighlightStyle(doc);
	const current = ranges[currentIndex];
	const others = ranges.filter((_, index) => index !== currentIndex);
	try {
		if (others.length)
			environment.registry.set(findHighlightName, environment.create(...others));
		else environment.registry.delete(findHighlightName);
		if (current)
			environment.registry.set(findCurrentHighlightName, environment.create(current));
		else environment.registry.delete(findCurrentHighlightName);
	} catch {
		selectFallback(doc, ranges, currentIndex);
		return false;
	}
	clearFallbackSelection(doc);
	highlightedDocs.add(doc);
	return true;
}

function clearDocumentHighlights(doc: Document): void {
	const environment = highlightEnvironment(doc);
	if (environment) {
		try {
			environment.registry.delete(findHighlightName);
			environment.registry.delete(findCurrentHighlightName);
		} catch {}
	}
	const injected = injectedStyles.get(doc);
	if (injected) {
		removeHighlightStyle(doc, injected);
		injectedStyles.delete(doc);
	}
	if (fallbackDocs.has(doc)) clearFallbackSelection(doc);
	highlightedDocs.delete(doc);
}

export function clearFindHighlights(doc?: Document): void {
	if (doc) {
		clearDocumentHighlights(doc);
		return;
	}
	const targets = new Set<Document>([
		...highlightedDocs,
		...injectedStyles.keys(),
		...fallbackDocs,
	]);
	if (typeof document !== 'undefined') targets.add(document);
	for (const target of targets) clearDocumentHighlights(target);
}

function elementParent(node: Node): Element | null {
	return node.nodeType === elementNodeType ? (node as Element) : node.parentElement;
}

function nearestScrollable(
	start: Element | null,
	boundary: Element,
	includeBoundary: boolean,
): Element | undefined {
	let element: Element | null = start;
	while (element) {
		if (element !== boundary || includeBoundary) {
			const style = element.ownerDocument?.defaultView?.getComputedStyle(element);
			const vertical = style?.overflowY;
			const horizontal = style?.overflowX;
			const scrollableY =
				vertical === 'auto' || vertical === 'scroll' || vertical === 'overlay';
			const scrollableX =
				horizontal === 'auto' || horizontal === 'scroll' || horizontal === 'overlay';
			if (scrollableY || scrollableX) return element;
		}
		if (element === boundary) break;
		element = element.parentElement;
	}
	return undefined;
}

function scrollContainerToRange(container: Element, rect: DOMRect): void {
	const box = container.getBoundingClientRect();
	if (rect.top < box.top || rect.bottom > box.bottom) {
		container.scrollTop += rect.top - box.top - Math.max(0, (box.height - rect.height) / 2);
	}
	if (rect.left < box.left || rect.right > box.right) {
		container.scrollLeft += rect.left - box.left - Math.max(0, (box.width - rect.width) / 2);
	}
}

function scrollWindowToRange(doc: Document, rect: DOMRect): void {
	const win = doc.defaultView;
	if (!win) return;
	const viewportHeight = win.innerHeight || doc.documentElement?.clientHeight || 0;
	const viewportWidth = win.innerWidth || doc.documentElement?.clientWidth || 0;
	if (!viewportHeight && !viewportWidth) return;
	let deltaY = 0;
	let deltaX = 0;
	if (rect.top < 0 || rect.bottom > viewportHeight) {
		deltaY = rect.top - Math.max(0, (viewportHeight - rect.height) / 2);
	}
	if (rect.left < 0 || rect.right > viewportWidth) {
		deltaX = rect.left - Math.max(0, (viewportWidth - rect.width) / 2);
	}
	if (!deltaX && !deltaY) return;
	try {
		win.scrollTo(win.scrollX + deltaX, win.scrollY + deltaY);
	} catch {}
}

export function scrollRangeIntoView(root: Document | HTMLElement, range: Range): void {
	let rect: DOMRect;
	try {
		rect = range.getBoundingClientRect();
	} catch {
		return;
	}
	const start = elementParent(range.startContainer);
	if (!rect.width && !rect.height) {
		try {
			start?.scrollIntoView({ block: 'center', inline: 'nearest' });
		} catch {}
		return;
	}
	const doc = documentFor(root);
	if (!isDocumentNode(root)) {
		const container = nearestScrollable(start, root, true);
		if (container) {
			scrollContainerToRange(container, rect);
		} else {
			try {
				start?.scrollIntoView({ block: 'center', inline: 'nearest' });
			} catch {}
		}
		return;
	}
	const body = doc.body;
	const container = body
		? nearestScrollable(start && body.contains(start) ? start : null, body, false)
		: undefined;
	if (container) {
		scrollContainerToRange(container, rect);
		try {
			rect = range.getBoundingClientRect();
		} catch {
			return;
		}
	}
	scrollWindowToRange(doc, rect);
}
