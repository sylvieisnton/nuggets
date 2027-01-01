import { call, isWeb, resolveUrl } from './bridge';

const xlink = 'http://www.w3.org/1999/xlink';
const sprites = new Map<string, Promise<string>>();
let sequence = 0;

async function inline(url: string): Promise<string> {
	const { body } = await call('resource', { url, kind: 'asset' });
	const parsed = new DOMParser().parseFromString(new TextDecoder().decode(body), 'image/svg+xml');
	const root = parsed.documentElement;
	const prefix = `__nsprite${++sequence}-`;
	for (const element of [root, ...root.querySelectorAll('*')]) {
		for (const { name, value } of [...element.attributes]) {
			if (name === 'id') element.setAttribute(name, prefix + value);
			else if (name.endsWith('href') && value.startsWith('#')) {
				element.setAttribute(name, `#${prefix}${value.slice(1)}`);
			} else if (value.includes('url(#')) {
				element.setAttribute(name, value.replaceAll('url(#', `url(#${prefix}`));
			}
		}
	}
	const container = document.importNode(root, true) as unknown as SVGElement;
	container.setAttribute('aria-hidden', 'true');
	container.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
	document.documentElement.append(container);
	return prefix;
}

function rewrite(use: Element): void {
	const value = use.getAttribute('href') ?? use.getAttributeNS(xlink, 'href');
	if (!value || value.startsWith('#')) return;
	const url = resolveUrl(value);
	if (!isWeb(url) || !url.hash) return;
	const fragment = url.hash.slice(1);
	url.hash = '';
	let sprite = sprites.get(url.href);
	if (!sprite) {
		sprite = inline(url.href);
		sprites.set(url.href, sprite);
		sprite.catch(() => sprites.delete(url.href));
	}
	void sprite.then(
		(prefix) => {
			const current = use.getAttribute('href') ?? use.getAttributeNS(xlink, 'href');
			if (current !== value) return;
			use.removeAttributeNS(xlink, 'href');
			use.setAttribute('href', `#${prefix}${fragment}`);
		},
		() => {},
	);
}

function visit(node: Node): void {
	if (!(node instanceof Element)) return;
	if (node.localName === 'use') rewrite(node);
	for (const use of node.querySelectorAll('use')) rewrite(use);
}

export function installSprites(): void {
	new MutationObserver((records) => {
		for (const record of records) {
			if (record.type === 'childList') record.addedNodes.forEach(visit);
			else if ((record.target as Element).localName === 'use')
				rewrite(record.target as Element);
		}
	}).observe(document, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['href', 'xlink:href'],
	});
}
