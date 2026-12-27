const elementNode = 1;
export const textNode = 3;

export function isElement(node: Node): node is Element {
	return node.nodeType === elementNode;
}

export function tagOf(node: Node): string {
	return ((node as Element).localName || node.nodeName || '').toLowerCase();
}

export function childrenOf(node: Node): Node[] {
	const children = node.childNodes;
	return children ? Array.from(children) : [];
}

export function getAttr(element: Element, name: string): string | null {
	try {
		return typeof element.getAttribute === 'function' ? element.getAttribute(name) : null;
	} catch {
		return null;
	}
}

export function collapseWhitespace(value: string): string {
	return value.replace(/\s+/g, ' ');
}
