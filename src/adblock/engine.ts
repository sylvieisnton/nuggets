import { CosmeticRuleIndex, parseCosmeticLine } from './engine/cosmetic';
import {
	hostMatchesDomain,
	hostSuffixes,
	isTopLevelNavigation,
	normalizeHostname,
	normalizeRequestHost,
	resourceTypeFor,
	resolveSourceHost,
	siteDomain,
} from './engine/host';
import {
	defaultOptions,
	hostsLinePattern,
	ignoredHostsNames,
	keywordForRule,
	parseNetworkLine,
	type ParsedNetworkRule,
} from './engine/network-rule';
import type {
	AdblockEngineStats,
	AdblockMode,
	AdblockRequestContext,
	AdblockResourceType,
	CompiledNetworkRule,
} from './engine/types';

export type {
	AdblockEngineStats,
	AdblockMode,
	AdblockRequestContext,
	AdblockResourceType,
} from './engine/types';
export { isTopLevelNavigation, resourceTypeFor } from './engine/host';
export { injectAdblockStyle } from './engine/html';

export class AdblockEngine {
	private sources: string[] = [];
	private hostRules = new Map<string, CompiledNetworkRule[]>();
	private keywordRules = new Map<string, CompiledNetworkRule[]>();
	private wildcardRules: CompiledNetworkRule[] = [];
	private networkRules = 0;
	private cosmetic = new CosmeticRuleIndex();

	get networkRuleCount(): number {
		return this.networkRules;
	}

	get cosmeticRuleCount(): number {
		return this.cosmetic.count;
	}

	get stats(): AdblockEngineStats {
		return { networkRules: this.networkRules, cosmeticRules: this.cosmetic.count };
	}

	compile(...sources: string[]): void {
		this.sources = sources;
		this.rebuild();
	}

	setFilters(...sources: string[]): void {
		this.compile(...sources);
	}

	addFilterList(...sources: string[]): void {
		this.sources.push(...sources);
		this.rebuild();
	}

	clear(): void {
		this.sources = [];
		this.reset();
	}

	matches(url: string, context?: AdblockRequestContext): boolean {
		let parsed: URL;
		try {
			parsed = new URL(url);
		} catch {
			return false;
		}
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
		const href = parsed.href;
		const host = normalizeRequestHost(parsed.hostname);
		const resourceType: AdblockResourceType = isTopLevelNavigation(context)
			? 'document'
			: resourceTypeFor(context?.destination);
		const sourceHost = resolveSourceHost(host, context);

		let foundBlock = false;
		let foundImportantBlock = false;
		let foundException = false;
		let foundImportantException = false;

		const inspect = (rule: CompiledNetworkRule) => {
			if (!this.ruleMatches(rule, href, host, resourceType, sourceHost)) return;
			if (rule.options.exception) {
				if (rule.options.important) foundImportantException = true;
				else foundException = true;
			} else if (rule.options.important) {
				foundImportantBlock = true;
			} else {
				foundBlock = true;
			}
		};

		for (const suffix of hostSuffixes(host)) {
			const rules = this.hostRules.get(suffix);
			if (rules) for (const rule of rules) inspect(rule);
		}

		if (this.keywordRules.size > 0) {
			const lowerHref = href.toLowerCase();
			for (let i = 0; i <= lowerHref.length - 4; i++) {
				const rules = this.keywordRules.get(lowerHref.slice(i, i + 4));
				if (rules) for (const rule of rules) inspect(rule);
			}
		}

		for (const rule of this.wildcardRules) inspect(rule);

		if (foundImportantBlock && !foundImportantException) return true;
		if (foundException || foundImportantException) return false;
		return foundBlock;
	}

	matchRequest(url: string, context?: AdblockRequestContext): boolean {
		return this.matches(url, context);
	}

	matchesRequest(url: string, context?: AdblockRequestContext): boolean {
		return this.matches(url, context);
	}

	blocked(url: string, context?: AdblockRequestContext): boolean {
		return this.matches(url, context);
	}

	cosmeticStyle(url: string, mode: AdblockMode = 'optimal'): string {
		return this.cosmetic.style(url, mode);
	}

	private ruleMatches(
		rule: CompiledNetworkRule,
		href: string,
		host: string,
		resourceType: AdblockResourceType,
		sourceHost: string,
	): boolean {
		const { options } = rule;
		if (options.resourceTypes.size > 0 && !options.resourceTypes.has(resourceType))
			return false;
		if (options.excludedTypes.has(resourceType)) return false;
		if (resourceType === 'document' && options.resourceTypes.size === 0 && !rule.host) {
			return false;
		}
		const isThirdParty = siteDomain(host) !== siteDomain(sourceHost);
		if (options.thirdParty !== undefined && options.thirdParty !== isThirdParty) return false;
		if (options.domains.include.length > 0) {
			if (!options.domains.include.some((domain) => hostMatchesDomain(sourceHost, domain))) {
				return false;
			}
		}
		if (options.domains.exclude.some((domain) => hostMatchesDomain(sourceHost, domain))) {
			return false;
		}
		if (rule.host) return true;
		return rule.regex ? rule.regex.test(href) : false;
	}

	private reset(): void {
		this.hostRules.clear();
		this.keywordRules.clear();
		this.wildcardRules = [];
		this.networkRules = 0;
		this.cosmetic.reset();
	}

	private rebuild(): void {
		this.reset();
		const lines = this.sources.join('\n').split(/\r?\n|\r/);
		const networkCandidates: ParsedNetworkRule[] = [];
		const badfilterKeys = new Set<string>();

		for (const rawLine of lines) {
			const line = rawLine.trim();
			if (!line) continue;
			if (line.startsWith('!')) continue;
			if (/^\[adblock plus/i.test(line)) continue;
			if (/^#(?![#@])/.test(line)) continue;

			const hostsMatch = hostsLinePattern.exec(line);
			if (hostsMatch) {
				const tokens = (hostsMatch[1] ?? '').split('#')[0]?.trim().split(/\s+/) ?? [];
				for (const token of tokens) {
					const host = normalizeHostname(token);
					if (!host || !host.includes('.') || ignoredHostsNames.has(host)) continue;
					const pattern = `||${host}^`;
					networkCandidates.push({
						options: defaultOptions(pattern),
						regex: null,
						host,
						pattern,
						badfilter: false,
					});
				}
				continue;
			}

			const cosmetic = parseCosmeticLine(line);
			if (cosmetic) {
				this.cosmetic.add(cosmetic);
				continue;
			}

			const parsed = parseNetworkLine(line);
			if (!parsed) continue;
			if (parsed.badfilter) {
				badfilterKeys.add(parsed.options.key);
				continue;
			}
			networkCandidates.push(parsed);
		}

		for (const rule of networkCandidates) {
			if (badfilterKeys.has(rule.options.key)) continue;
			this.addNetworkRule(rule);
		}
	}

	private addNetworkRule(rule: CompiledNetworkRule): void {
		this.networkRules++;
		if (rule.host) {
			let list = this.hostRules.get(rule.host);
			if (!list) {
				list = [];
				this.hostRules.set(rule.host, list);
			}
			list.push(rule);
			return;
		}
		const keyword = keywordForRule(rule);
		if (keyword) {
			let list = this.keywordRules.get(keyword);
			if (!list) {
				list = [];
				this.keywordRules.set(keyword, list);
			}
			list.push(rule);
		} else {
			this.wildcardRules.push(rule);
		}
	}
}
