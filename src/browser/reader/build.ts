import { childrenOf, getAttr, isElement, tagOf, textNode } from './dom';
import { maxReaderImages, maxReaderNodes, maxReaderTextLength } from './limits';
import { hasVisibleContent, normalizeReaderText } from './nodes';
import type { ReaderNode, ReaderTag } from './types';
import { resolveReaderImageTarget, resolveReaderLink } from './urls';
import { isIgnoredElement } from './visibility';

const textTags = new Set([
	'p',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'blockquote',
	'figcaption',
	'li',
	'em',
	'strong',
	'code',
]);
const listTags = new Set(['ul', 'ol']);

export type BuildContext = {
	pageUrl: string;
	appOrigin: string;
	preserveWhitespace: boolean;
	inline: boolean;
};

export type BuildState = {
	count: number;
	textLength: number;
	images: number;
};

function pushWrapped(
	result: ReaderNode[],
	tag: ReaderTag,
	element: Node,
	context: BuildContext,
	state: BuildState,
): void {
	const children = buildChildren(element, context, state);
	if (!hasVisibleContent(children)) return;
	result.push({ type: 'element', tag, children });
	state.count += 1;
}

export function buildChildren(
	parent: Node,
	context: BuildContext,
	state: BuildState,
): ReaderNode[] {
	const result: ReaderNode[] = [];
	for (const child of childrenOf(parent)) {
		if (state.count >= maxReaderNodes || state.textLength >= maxReaderTextLength) break;
		if (child.nodeType === textNode) {
			const text = normalizeReaderText(child.nodeValue ?? '', context.preserveWhitespace);
			if (!text) continue;
			if (!context.preserveWhitespace && !context.inline && !text.trim()) continue;
			const remaining = maxReaderTextLength - state.textLength;
			const clipped = text.slice(0, remaining);
			if (!clipped) continue;
			result.push({ type: 'text', text: clipped });
			state.count += 1;
			state.textLength += clipped.length;
			continue;
		}
		if (!isElement(child)) continue;
		if (isIgnoredElement(child)) continue;
		const tag = tagOf(child);
		if (tag === 'img') {
			if (state.images >= maxReaderImages) continue;
			const imageTarget = resolveReaderImageTarget(
				getAttr(child, 'src'),
				context.pageUrl,
				context.appOrigin,
			);
			if (!imageTarget) continue;
			const alt = (getAttr(child, 'alt') ?? '').trim().slice(0, 300);
			result.push({ type: 'element', tag: 'img', children: [], imageTarget, alt });
			state.count += 1;
			state.images += 1;
			continue;
		}
		if (tag === 'a') {
			const children = buildChildren(child, { ...context, inline: true }, state);
			if (!hasVisibleContent(children)) continue;
			const href = resolveReaderLink(
				getAttr(child, 'href'),
				context.pageUrl,
				context.appOrigin,
			);
			if (!href) {
				result.push(...children);
				continue;
			}
			result.push({ type: 'element', tag: 'a', children, href });
			state.count += 1;
			continue;
		}
		if (listTags.has(tag)) {
			const children = buildChildren(child, { ...context, inline: false }, state);
			const items = children.filter(
				(node) =>
					node.type === 'element' &&
					(node.tag === 'li' || node.tag === 'ul' || node.tag === 'ol'),
			);
			if (!items.length) continue;
			result.push({ type: 'element', tag: tag as 'ul' | 'ol', children: items });
			state.count += 1;
			continue;
		}
		if (tag === 'figure' || tag === 'pre') {
			const childContext =
				tag === 'pre'
					? { ...context, inline: true, preserveWhitespace: true }
					: { ...context, inline: false };
			pushWrapped(result, tag, child, childContext, state);
			continue;
		}
		if (tag === 'tr') {
			const cells: ReaderNode[] = [];
			for (const cell of childrenOf(child)) {
				if (!isElement(cell) || isIgnoredElement(cell)) continue;
				if (tagOf(cell) !== 'td' && tagOf(cell) !== 'th') continue;
				const content = buildChildren(cell, { ...context, inline: true }, state);
				if (!hasVisibleContent(content)) continue;
				if (cells.length) cells.push({ type: 'text', text: ' · ' });
				cells.push(...content);
			}
			if (!cells.length) continue;
			result.push({ type: 'element', tag: 'p', children: cells });
			state.count += 1;
			continue;
		}
		if (textTags.has(tag)) {
			pushWrapped(result, tag as ReaderTag, child, { ...context, inline: true }, state);
			continue;
		}
		result.push(...buildChildren(child, context, state));
	}
	return result;
}
