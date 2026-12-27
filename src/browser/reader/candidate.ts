import { childrenOf, collapseWhitespace, getAttr, isElement, tagOf, textNode } from './dom';
import { minReaderExtractLength } from './limits';
import { isHiddenElement, isIgnoredElement, linkTextLength, visibleText } from './visibility';

const maxReaderDomNodes = 20000;

const contentTags = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'li']);

type ContentScore = {
	score: number;
	textLength: number;
	paragraphs: number;
};

type ArticleCandidate = {
	element: Element;
	score: ContentScore;
};

function scoreElement(
	element: Element,
	memo: Map<Element, ContentScore>,
	budget: { nodes: number },
): ContentScore {
	const cached = memo.get(element);
	if (cached) return cached;
	const zero: ContentScore = { score: 0, textLength: 0, paragraphs: 0 };
	if (budget.nodes <= 0 || isIgnoredElement(element)) {
		memo.set(element, zero);
		return zero;
	}
	budget.nodes -= 1;
	const tag = tagOf(element);
	if (contentTags.has(tag)) {
		const text = visibleText(element);
		if (!text) {
			memo.set(element, zero);
			return zero;
		}
		const paragraphs = tag === 'p' ? 1 : 0;
		const score = Math.max(
			0,
			text.length + (tag === 'p' ? 40 : 10) - linkTextLength(element) * 2,
		);
		const result: ContentScore = { score, textLength: text.length, paragraphs };
		memo.set(element, result);
		return result;
	}
	let score = 0;
	let textLength = 0;
	let paragraphs = 0;
	for (const child of childrenOf(element)) {
		if (child.nodeType === textNode) {
			const direct = collapseWhitespace(child.nodeValue ?? '').trim();
			if (direct) {
				textLength += direct.length;
				score += Math.min(direct.length, 500) * 0.5;
			}
			continue;
		}
		if (!isElement(child)) continue;
		const childScore = scoreElement(child, memo, budget);
		score += childScore.score;
		textLength += childScore.textLength;
		paragraphs += childScore.paragraphs;
	}
	const result: ContentScore = { score, textLength, paragraphs };
	memo.set(element, result);
	return result;
}

function isSemanticContainer(element: Element): boolean {
	const tag = tagOf(element);
	if (tag === 'article' || tag === 'main') return true;
	const role = (getAttr(element, 'role') ?? '').trim().toLowerCase();
	if (role === 'main' || role === 'article') return true;
	return (getAttr(element, 'itemprop') ?? '').trim().toLowerCase() === 'articlebody';
}

function isCandidateContainer(element: Element): boolean {
	const tag = tagOf(element);
	return (
		tag === 'body' ||
		tag === 'article' ||
		tag === 'main' ||
		tag === 'section' ||
		tag === 'div' ||
		tag === 'td' ||
		isSemanticContainer(element)
	);
}

export function findArticleCandidate(body: Element): ArticleCandidate | undefined {
	const memo = new Map<Element, ContentScore>();
	const budget = { nodes: maxReaderDomNodes };
	const candidates: (ArticleCandidate & { semantic: boolean })[] = [];
	const walk = (element: Element): void => {
		if (isIgnoredElement(element)) return;
		if (isCandidateContainer(element)) {
			const score = scoreElement(element, memo, budget);
			if (score.textLength > 0) {
				candidates.push({ element, score, semantic: isSemanticContainer(element) });
			}
		}
		for (const child of childrenOf(element)) {
			if (isElement(child)) walk(child);
		}
	};
	walk(body);
	if (!candidates.length) return undefined;
	let best = candidates[0];
	for (const candidate of candidates) {
		if (candidate.score.score > best.score.score) best = candidate;
	}
	if (best.score.score <= 0) return undefined;
	const semantic = candidates.filter(
		(candidate) =>
			candidate.semantic &&
			candidate.score.score >= best.score.score * 0.6 &&
			candidate.score.textLength >= minReaderExtractLength,
	);
	if (semantic.length) {
		let bestSemantic = semantic[0];
		for (const candidate of semantic) {
			if (candidate.score.score > bestSemantic.score.score) bestSemantic = candidate;
		}
		return { element: bestSemantic.element, score: bestSemantic.score };
	}
	return { element: best.element, score: best.score };
}

export function findFirstHeading(root: Element): string {
	let found = '';
	const walk = (node: Node): boolean => {
		if (found) return true;
		if (!isElement(node)) return false;
		if (isHiddenElement(node)) return false;
		const tag = tagOf(node);
		if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'template') {
			return false;
		}
		if (tag === 'h1') {
			const text = visibleText(node);
			if (text) {
				found = text;
				return true;
			}
			return false;
		}
		for (const child of childrenOf(node)) {
			if (walk(child)) return true;
		}
		return false;
	};
	walk(root);
	return found;
}
