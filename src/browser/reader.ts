import { buildChildren, type BuildContext, type BuildState } from './reader/build';
import { findArticleCandidate, findFirstHeading } from './reader/candidate';
import { collapseWhitespace } from './reader/dom';
import {
	minReaderArticleLength,
	minReaderArticleScore,
	minReaderExtractLength,
} from './reader/limits';
import { cleanupNodes, dropLeadingTitle, readerTextLength } from './reader/nodes';
import type { ReaderArticle, ReaderExtractOptions } from './reader/types';
import { normalizeOrigin, safeHttpUrl } from './reader/urls';

export * from './reader/limits';
export { renderReaderContent } from './reader/render';
export * from './reader/settings';
export * from './reader/types';
export {
	resolveReaderImageTarget,
	resolveReaderLink,
	safeReaderImageSrc,
	safeReaderLinkHref,
} from './reader/urls';

function readerTitle(doc: Document, root: Element, pageUrl: string): string {
	const heading = findFirstHeading(root) || (doc.body ? findFirstHeading(doc.body) : '');
	const title = collapseWhitespace(heading || doc.title || '')
		.trim()
		.slice(0, 300);
	if (title) return title;
	try {
		return new URL(pageUrl).hostname;
	} catch {
		return 'Untitled';
	}
}

export function looksLikeArticle(doc: Document | null | undefined): boolean {
	try {
		if (!doc || !doc.body) return false;
		const candidate = findArticleCandidate(doc.body);
		if (!candidate) return false;
		return (
			candidate.score.score >= minReaderArticleScore &&
			candidate.score.textLength >= minReaderArticleLength &&
			candidate.score.paragraphs >= 1
		);
	} catch {
		return false;
	}
}

export function extractReaderArticle(
	doc: Document | null | undefined,
	options: ReaderExtractOptions = {},
): ReaderArticle | undefined {
	try {
		if (!doc || !doc.body) return undefined;
		const pageUrl = safeHttpUrl(options.pageUrl) ?? 'https://example.invalid/';
		const appOrigin = normalizeOrigin(options.appOrigin) ?? new URL(pageUrl).origin;
		const candidate = findArticleCandidate(doc.body);
		if (!candidate) return undefined;
		const title = readerTitle(doc, candidate.element, pageUrl);
		const context: BuildContext = {
			pageUrl,
			appOrigin,
			preserveWhitespace: false,
			inline: false,
		};
		const state: BuildState = { count: 0, textLength: 0, images: 0 };
		let nodes = cleanupNodes(buildChildren(candidate.element, context, state));
		nodes = dropLeadingTitle(nodes, title);
		if (!nodes.length || readerTextLength(nodes) < minReaderExtractLength) return undefined;
		let site = '';
		try {
			site = new URL(pageUrl).hostname;
		} catch {
			site = '';
		}
		return { title, site, url: pageUrl, nodes };
	} catch {
		return undefined;
	}
}
