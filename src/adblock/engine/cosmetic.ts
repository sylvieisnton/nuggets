import { hostMatchesDomain, hostSuffixes, normalizeHostname, normalizeRequestHost } from './host';
import type { AdblockMode, CosmeticMarker, ParsedCosmetic, SpecificCosmeticRule } from './types';

const unsupportedCosmeticPseudos = [
	':style(',
	':remove(',
	':has-text(',
	':xpath(',
	':upward(',
	':nth-ancestor(',
	':matches-css(',
	':matches-attr(',
	':matches-path(',
	':matches-media(',
	':watch-attr(',
	':others(',
	':remove-attr(',
	':remove-class(',
	':min-text-length(',
	':contains(',
];

function parseCosmeticDomains(
	prefix: string,
): { include: string[]; exclude: string[] } | undefined {
	const include: string[] = [];
	const exclude: string[] = [];
	if (!prefix.trim()) return { include, exclude };
	for (const raw of prefix.split(',')) {
		const token = raw.trim();
		if (!token) continue;
		const negated = token.startsWith('~');
		const host = normalizeHostname(negated ? token.slice(1) : token);
		if (!host) return undefined;
		if (negated) exclude.push(host);
		else include.push(host);
	}
	return { include, exclude };
}

function isValidCosmeticSelector(selector: string): boolean {
	if (!selector) return false;
	if (/[{}\u0000-\u001f\u007f]|<\//.test(selector)) return false;
	if (/^[>+~,]|[>+~,]$/.test(selector)) return false;
	if (selector.includes('/*') || selector.includes('*/')) return false;
	let quote = '';
	const closers: string[] = [];
	for (let i = 0; i < selector.length; i++) {
		const ch = selector[i]!;
		if (ch === '\\') {
			if (i + 1 >= selector.length) return false;
			i++;
			continue;
		}
		if (quote) {
			if (ch === quote) quote = '';
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			continue;
		}
		if (ch === '[') closers.push(']');
		else if (ch === '(') closers.push(')');
		else if (ch === ']' || ch === ')') {
			if (closers.pop() !== ch) return false;
		} else if (ch === ';' || ch === '@') {
			return false;
		}
	}
	return quote === '' && closers.length === 0;
}

export function parseCosmeticLine(line: string): ParsedCosmetic | undefined {
	const match = /^(.*?)(#@#|##|#\?#|#\$#|#%#)(.*)$/.exec(line);
	if (!match) return undefined;
	const prefix = match[1] ?? '';
	const marker = match[2] ?? '';
	const selector = (match[3] ?? '').trim();
	if (marker !== '##' && marker !== '#@#') return { kind: 'skip' };
	if (!selector) return { kind: 'skip' };
	if (selector.startsWith('+js(') || selector.startsWith('^')) return { kind: 'skip' };
	if (!isValidCosmeticSelector(selector)) return { kind: 'skip' };
	const lowerSelector = selector.toLowerCase();
	if (unsupportedCosmeticPseudos.some((pseudo) => lowerSelector.includes(pseudo))) {
		return { kind: 'skip' };
	}
	const domains = parseCosmeticDomains(prefix);
	if (!domains) return { kind: 'skip' };
	const cosmeticMarker = marker as CosmeticMarker;
	if (cosmeticMarker === '#@#') {
		if (domains.include.length === 0 && domains.exclude.length === 0) {
			return { kind: 'generic-exception', selector };
		}
		if (domains.include.length === 0) return { kind: 'skip' };
		return {
			kind: 'specific-exception',
			selector,
			include: domains.include,
			exclude: domains.exclude,
		};
	}
	if (domains.include.length === 0 && domains.exclude.length === 0) {
		return { kind: 'generic', selector };
	}
	if (domains.include.length === 0) {
		return { kind: 'specific', selector, include: [], exclude: domains.exclude };
	}
	return {
		kind: 'specific',
		selector,
		include: domains.include,
		exclude: domains.exclude,
	};
}

export class CosmeticRuleIndex {
	private genericSelectors = new Set<string>();
	private genericExceptions = new Set<string>();
	private genericExcludedByDomain = new Map<string, Set<string>>();
	private specificRules = new Map<string, SpecificCosmeticRule[]>();
	private specificExceptions = new Map<string, SpecificCosmeticRule[]>();
	private ruleCount = 0;

	get count(): number {
		return this.ruleCount;
	}

	reset(): void {
		this.genericSelectors.clear();
		this.genericExceptions.clear();
		this.genericExcludedByDomain.clear();
		this.specificRules.clear();
		this.specificExceptions.clear();
		this.ruleCount = 0;
	}

	style(url: string, mode: AdblockMode): string {
		if (mode !== 'optimal' && mode !== 'complete') return '';
		let parsed: URL;
		try {
			parsed = new URL(url);
		} catch {
			return '';
		}
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
		const host = normalizeRequestHost(parsed.hostname);
		const suffixes = hostSuffixes(host);
		const excluded = new Set<string>(this.genericExceptions);
		for (const suffix of suffixes) {
			const exceptions = this.specificExceptions.get(suffix);
			if (!exceptions) continue;
			for (const rule of exceptions) {
				if (rule.exclude.some((domain) => hostMatchesDomain(host, domain))) continue;
				excluded.add(rule.selector);
			}
		}

		const result = new Set<string>();
		for (const suffix of suffixes) {
			const rules = this.specificRules.get(suffix);
			if (!rules) continue;
			for (const rule of rules) {
				if (excluded.has(rule.selector)) continue;
				if (rule.exclude.some((domain) => hostMatchesDomain(host, domain))) continue;
				result.add(rule.selector);
			}
		}

		if (mode === 'complete') {
			for (const selector of this.genericSelectors) {
				if (excluded.has(selector)) continue;
				if (this.genericSelectorExcluded(host, selector)) continue;
				result.add(selector);
			}
		}

		if (result.size === 0) return '';
		return [...result].map((selector) => `${selector}{display:none!important;}`).join('\n');
	}

	add(parsed: ParsedCosmetic): void {
		if (parsed.kind === 'skip') return;
		this.ruleCount++;
		if (parsed.kind === 'generic') {
			this.genericSelectors.add(parsed.selector);
			return;
		}
		if (parsed.kind === 'generic-exception') {
			this.genericExceptions.add(parsed.selector);
			return;
		}
		if (parsed.kind === 'specific-exception') {
			for (const domain of parsed.include) {
				let rules = this.specificExceptions.get(domain);
				if (!rules) {
					rules = [];
					this.specificExceptions.set(domain, rules);
				}
				rules.push({ selector: parsed.selector, exclude: parsed.exclude });
			}
			return;
		}
		if (parsed.include.length === 0) {
			this.genericSelectors.add(parsed.selector);
			for (const domain of parsed.exclude) {
				let set = this.genericExcludedByDomain.get(domain);
				if (!set) {
					set = new Set();
					this.genericExcludedByDomain.set(domain, set);
				}
				set.add(parsed.selector);
			}
			return;
		}
		for (const domain of parsed.include) {
			let rules = this.specificRules.get(domain);
			if (!rules) {
				rules = [];
				this.specificRules.set(domain, rules);
			}
			rules.push({ selector: parsed.selector, exclude: parsed.exclude });
		}
	}

	private genericSelectorExcluded(host: string, selector: string): boolean {
		for (const suffix of hostSuffixes(host)) {
			const selectors = this.genericExcludedByDomain.get(suffix);
			if (selectors?.has(selector)) return true;
		}
		return false;
	}
}
