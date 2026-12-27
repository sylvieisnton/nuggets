import { proxiedUrl } from '../proxy';
import { safeReaderImageSrc, safeReaderLinkHref, type ReaderNode } from './reader';

export async function resolveReaderImages(
	nodes: readonly ReaderNode[],
	appOrigin: string,
): Promise<ReaderNode[]> {
	const result: ReaderNode[] = [];
	for (const node of nodes) {
		if (node.type === 'text') {
			result.push(node);
			continue;
		}
		if (node.tag === 'img') {
			let safe = node.src ? safeReaderImageSrc(node.src, appOrigin) : undefined;
			if (!safe && node.imageTarget) {
				try {
					const proxied = await proxiedUrl(node.imageTarget);
					safe = proxied ? safeReaderImageSrc(proxied, appOrigin) : undefined;
				} catch {
					safe = undefined;
				}
			}
			if (safe) {
				result.push({
					type: 'element',
					tag: 'img',
					children: [],
					src: safe,
					alt: node.alt,
				});
			}
			continue;
		}
		const children = await resolveReaderImages(node.children, appOrigin);
		result.push({ ...node, children });
	}
	return result;
}

export async function resolveReaderLinks(
	nodes: readonly ReaderNode[],
	appOrigin: string,
): Promise<Map<string, string>> {
	const targets = new Set<string>();
	const collect = (list: readonly ReaderNode[]) => {
		for (const node of list) {
			if (node.type !== 'element') continue;
			if (node.tag === 'a' && node.href) targets.add(node.href);
			collect(node.children);
		}
	};
	collect(nodes);
	const resolved = new Map<string, string>();
	await Promise.all(
		[...targets].map(async (target) => {
			try {
				const proxied = await proxiedUrl(target);
				const safe = proxied ? safeReaderLinkHref(proxied, appOrigin) : undefined;
				if (safe) resolved.set(target, safe);
			} catch {}
		}),
	);
	return resolved;
}
