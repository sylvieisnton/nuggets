import { childrenOf, collapseWhitespace, getAttr, isElement, tagOf, textNode } from './dom';

const ignoredTags = new Set([
	'script',
	'style',
	'noscript',
	'template',
	'svg',
	'math',
	'canvas',
	'iframe',
	'frame',
	'frameset',
	'object',
	'embed',
	'applet',
	'form',
	'input',
	'button',
	'select',
	'textarea',
	'option',
	'optgroup',
	'progress',
	'meter',
	'dialog',
	'nav',
	'footer',
	'aside',
	'header',
	'menu',
	'video',
	'audio',
	'source',
	'track',
	'map',
	'area',
	'link',
	'meta',
	'base',
	'title',
]);

const ignoredRoles = new Set([
	'navigation',
	'banner',
	'contentinfo',
	'complementary',
	'search',
	'dialog',
	'alertdialog',
	'menu',
	'menubar',
	'toolbar',
	'form',
]);

const boilerplateToken =
	/^(?:comment|comments|share|sharing|social|sidebar|footer|header|nav|navbar|navigation|menu|promo|advert|advertisement|ads|ad|banner|donate|donation|fundraising|related|recommended|recommendations|subscribe|newsletter|cookie|cookies|popup|modal|breadcrumb|breadcrumbs|disqus|respond|reply|sitenotice|sitesub|centralnotice|mw-indicators|mw-editsection)(?:$|[-_])/i;

export function isHiddenElement(element: Element): boolean {
	if (getAttr(element, 'hidden') !== null) return true;
	if ((getAttr(element, 'aria-hidden') ?? '').toLowerCase() === 'true') return true;
	const style = getAttr(element, 'style');
	return Boolean(
		style && /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(style),
	);
}

export function isIgnoredElement(element: Element): boolean {
	const tag = tagOf(element);
	if (ignoredTags.has(tag)) return true;
	const role = (getAttr(element, 'role') ?? '').trim().toLowerCase();
	if (ignoredRoles.has(role)) return true;
	if (isHiddenElement(element)) return true;
	const classAndId = `${getAttr(element, 'class') ?? ''} ${getAttr(element, 'id') ?? ''}`;
	for (const token of classAndId.split(/\s+/)) {
		if (token && boilerplateToken.test(token)) return true;
	}
	return false;
}

export function visibleText(node: Node): string {
	let text = '';
	const walk = (current: Node, root: boolean) => {
		if (current.nodeType === textNode) {
			text += current.nodeValue ?? '';
			return;
		}
		if (!isElement(current)) return;
		if (!root && isIgnoredElement(current)) return;
		for (const child of childrenOf(current)) walk(child, false);
	};
	walk(node, true);
	return collapseWhitespace(text);
}

export function linkTextLength(node: Node): number {
	let total = 0;
	const walk = (current: Node, inLink: boolean) => {
		if (current.nodeType === textNode) {
			if (inLink) total += (current.nodeValue ?? '').trim().length;
			return;
		}
		if (!isElement(current)) return;
		if (isIgnoredElement(current)) return;
		const link = inLink || tagOf(current) === 'a';
		for (const child of childrenOf(current)) walk(child, link);
	};
	walk(node, false);
	return total;
}
