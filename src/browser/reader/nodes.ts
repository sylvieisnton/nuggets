import { collapseWhitespace } from './dom';
import type { ReaderNode } from './types';

export function normalizeReaderText(text: string, preserveWhitespace: boolean): string {
	if (preserveWhitespace) return text.replace(/\r\n?/g, '\n');
	return collapseWhitespace(text);
}

export function hasVisibleContent(nodes: readonly ReaderNode[]): boolean {
	for (const node of nodes) {
		if (node.type === 'text') {
			if (node.text.trim()) return true;
		} else if (node.tag === 'img') {
			return true;
		} else if (hasVisibleContent(node.children)) {
			return true;
		}
	}
	return false;
}

export function cleanupNodes(nodes: readonly ReaderNode[]): ReaderNode[] {
	const merged: ReaderNode[] = [];
	for (const node of nodes) {
		if (node.type === 'text') {
			if (!node.text) continue;
			const previous = merged[merged.length - 1];
			if (previous && previous.type === 'text') previous.text += node.text;
			else merged.push({ type: 'text', text: node.text });
			continue;
		}
		const children = cleanupNodes(node.children);
		if (node.tag !== 'img' && !hasVisibleContent(children)) continue;
		merged.push({ ...node, children });
	}
	while (merged.length) {
		const first = merged[0];
		if (first.type !== 'text' || first.text.trim()) break;
		merged.shift();
	}
	while (merged.length) {
		const last = merged[merged.length - 1];
		if (last.type !== 'text' || last.text.trim()) break;
		merged.pop();
	}
	return merged;
}

function readerNodeText(node: ReaderNode): string {
	if (node.type === 'text') return node.text;
	return node.children.map(readerNodeText).join('');
}

export function readerTextLength(nodes: readonly ReaderNode[]): number {
	let length = 0;
	for (const node of nodes) {
		if (node.type === 'text') length += node.text.length;
		else length += readerTextLength(node.children);
	}
	return length;
}

export function dropLeadingTitle(nodes: ReaderNode[], title: string): ReaderNode[] {
	const target = collapseWhitespace(title).trim().toLowerCase();
	if (!target) return nodes;
	const index = nodes.findIndex((node) =>
		node.type === 'text' ? Boolean(node.text.trim()) : true,
	);
	if (index === -1) return nodes;
	const first = nodes[index];
	if (first.type !== 'element' || first.tag !== 'h1') return nodes;
	if (collapseWhitespace(readerNodeText(first)).trim().toLowerCase() !== target) return nodes;
	return [...nodes.slice(0, index), ...nodes.slice(index + 1)];
}
