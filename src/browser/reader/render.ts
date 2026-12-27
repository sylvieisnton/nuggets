import type { ReaderNode, ReaderRenderOptions } from './types';
import { safeReaderImageSrc, safeReaderLinkHref } from './urls';

function appendReaderNodes(
	doc: Document,
	parent: Node,
	nodes: readonly ReaderNode[],
	options: ReaderRenderOptions,
): void {
	for (const node of nodes) {
		if (node.type === 'text') {
			parent.appendChild(doc.createTextNode(node.text));
			continue;
		}
		const element = doc.createElement(node.tag);
		const appOrigin =
			options.appOrigin ??
			(typeof doc.location?.origin === 'string' ? doc.location.origin : '');
		if (node.tag === 'a' && node.href) {
			const target = node.href;
			const resolved = options.resolveLinkHref?.(target);
			const href = resolved ? safeReaderLinkHref(resolved, appOrigin) : undefined;
			if (href) {
				element.setAttribute('href', href);
			} else {
				element.setAttribute('role', 'link');
				element.setAttribute('tabindex', '0');
			}
			element.setAttribute('rel', 'noreferrer noopener');
			const openNewTab = () => (options.onLinkNewTab ?? options.onLinkClick)?.(target);
			const openCurrent = () => options.onLinkClick?.(target);
			element.addEventListener('click', (event) => {
				event.preventDefault();
				const mouse = event as MouseEvent;
				const modified = mouse.ctrlKey || mouse.metaKey || mouse.shiftKey || mouse.altKey;
				if ((mouse.button !== undefined && mouse.button !== 0) || modified) openNewTab();
				else openCurrent();
			});
			element.addEventListener('auxclick', (event) => {
				const mouse = event as MouseEvent;
				if (mouse.button !== 1) return;
				event.preventDefault();
				openNewTab();
			});
			if (!href) {
				element.addEventListener('keydown', (event) => {
					const key = (event as KeyboardEvent).key;
					if (key !== 'Enter' && key !== ' ') return;
					event.preventDefault();
					openCurrent();
				});
			}
		} else if (node.tag === 'img') {
			const src = node.src ? safeReaderImageSrc(node.src, appOrigin) : undefined;
			if (!src) continue;
			element.setAttribute('src', src);
			element.setAttribute('alt', node.alt ?? '');
			element.setAttribute('loading', 'lazy');
			element.setAttribute('decoding', 'async');
			element.setAttribute('referrerpolicy', 'no-referrer');
			element.addEventListener('error', () => element.remove());
		}
		appendReaderNodes(doc, element, node.children, options);
		parent.appendChild(element);
	}
}

export function renderReaderContent(
	doc: Document,
	nodes: readonly ReaderNode[],
	options: ReaderRenderOptions = {},
): DocumentFragment {
	const fragment = doc.createDocumentFragment();
	appendReaderNodes(doc, fragment, nodes, options);
	return fragment;
}
