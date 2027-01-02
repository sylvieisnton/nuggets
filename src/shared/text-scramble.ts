import { scrambleData, scrambleFamily, scrambleMap } from './build-secrets';

const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const plainElements = 'script, style, input, textarea, select, option, code, pre, kbd';
const skipped = `${plainElements}, [contenteditable], [style*="font-family"]`;
const scrambled = new WeakMap<Node, string>();

export function scrambleText(text: string): string {
	if (!scrambleMap) return text;
	return text.replace(/[A-Za-z0-9]/g, (char) => scrambleMap[alphabet.indexOf(char)]!);
}

function scrambleNode(node: Text): void {
	if (scrambled.get(node) === node.data || node.parentElement?.closest(skipped)) return;
	const text = scrambleText(node.data);
	scrambled.set(node, text);
	if (text !== node.data) node.data = text;
}

function scrambleTree(root: Node): void {
	if (root instanceof Text) return scrambleNode(root);
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) scrambleNode(walker.currentNode as Text);
}

function loadFont(): void {
	const bytes = Uint8Array.from(atob(scrambleData), (char) => char.charCodeAt(0));
	document.fonts.add(new FontFace(scrambleFamily, bytes, { weight: '100 900' }));
	const style = document.createElement('style');
	style.textContent = `${plainElements} { font-family: 'Inter Variable', sans-serif !important; }`;
	document.head.append(style);
}

export function startTextScramble(): void {
	if (!scrambleMap) return;
	loadFont();
	new MutationObserver((records) => {
		for (const record of records) {
			if (record.type === 'characterData') scrambleTree(record.target);
			else record.addedNodes.forEach(scrambleTree);
		}
	}).observe(document.body, { childList: true, characterData: true, subtree: true });
	scrambleTree(document.body);
}
