import { normalizeHostname } from './host';
import type {
	AdblockResourceType,
	CompiledNetworkRule,
	DomainCondition,
	NetworkRuleOptions,
} from './types';

export type ParsedNetworkRule = CompiledNetworkRule & { badfilter: boolean };

const pureHostPattern =
	/^\|\|([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*)\^$/i;

export const hostsLinePattern = /^(?:0\.0\.0\.0|127\.0\.0\.1|::1|::)\s+(.+)$/;

export const ignoredHostsNames = new Set([
	'localhost',
	'localhost.localdomain',
	'local',
	'broadcasthost',
	'ip6-localhost',
	'ip6-loopback',
	'ip6-allnodes',
	'ip6-allrouters',
	'ip6-allhosts',
]);

const allResourceTypes: readonly AdblockResourceType[] = [
	'document',
	'subdocument',
	'script',
	'image',
	'stylesheet',
	'font',
	'media',
	'object',
	'xmlhttprequest',
	'ping',
	'websocket',
	'popup',
	'other',
];

const resourceTypeAliases: Readonly<Record<string, AdblockResourceType>> = {
	document: 'document',
	doc: 'document',
	subdocument: 'subdocument',
	frame: 'subdocument',
	script: 'script',
	image: 'image',
	img: 'image',
	stylesheet: 'stylesheet',
	css: 'stylesheet',
	font: 'font',
	media: 'media',
	object: 'object',
	xmlhttprequest: 'xmlhttprequest',
	xhr: 'xmlhttprequest',
	ping: 'ping',
	beacon: 'ping',
	websocket: 'websocket',
	other: 'other',
	popup: 'popup',
};

function patternToRegex(pattern: string, matchCase: boolean): RegExp | undefined {
	let source = '';
	let index = 0;
	if (pattern.startsWith('||')) {
		source += '^(?:[^:/?#]+:)?//(?:[^/?#]*@)?(?:[^/?#]*\\.)?';
		index = 2;
	} else if (pattern.startsWith('|')) {
		source += '^';
		index = 1;
	}
	let end = pattern.length;
	let endAnchor = false;
	if (end > index && pattern.endsWith('|')) {
		endAnchor = true;
		end--;
	}
	if (index >= end) return undefined;
	for (let i = index; i < end; i++) {
		const ch = pattern[i]!;
		if (ch === '*') {
			source += '.*';
		} else if (ch === '^') {
			source += '(?:[^a-zA-Z0-9_.%-]|$)';
		} else if (/[\\^$.*+?()[\]{}|]/.test(ch)) {
			source += `\\${ch}`;
		} else {
			source += ch;
		}
	}
	if (endAnchor) source += '$';
	try {
		return new RegExp(source, matchCase ? '' : 'i');
	} catch {
		return undefined;
	}
}

function patternKeyword(pattern: string, isRegex: boolean): string | undefined {
	if (isRegex) {
		if (/[|?()*+[\]{}\\]/.test(pattern)) return undefined;
		const match = /[a-zA-Z0-9_%.-]{4,}/.exec(pattern);
		return match ? match[0].slice(0, 4).toLowerCase() : undefined;
	}
	const cleaned = pattern.replace(/^\|\|?/, '').replace(/\|$/, '');
	let best = '';
	for (const segment of cleaned.split(/[*^]/)) {
		if (segment.length > best.length) best = segment;
	}
	if (best.length < 4 || best.includes('\\')) return undefined;
	return best.slice(0, 4).toLowerCase();
}

export function defaultOptions(pattern: string): NetworkRuleOptions {
	return {
		exception: false,
		important: false,
		matchCase: false,
		resourceTypes: new Set(),
		excludedTypes: new Set(),
		domains: { include: [], exclude: [] },
		key: `${pattern.toLowerCase()}$`,
	};
}

export function parseNetworkLine(line: string): ParsedNetworkRule | undefined {
	let text = line;
	let exception = false;
	if (text.startsWith('@@')) {
		exception = true;
		text = text.slice(2);
	}
	if (!text) return undefined;

	const splitOptions = (value: string): string[] =>
		value
			.split(',')
			.map((token) => token.trim())
			.filter(Boolean);
	let pattern = text;
	let optionTokens: string[] = [];
	let dollar = -1;
	if (text.startsWith('/')) {
		const regexWithOptions = /^\/(.*)\/(?:\$(.*))?$/.exec(text);
		if (regexWithOptions) {
			pattern = `/${regexWithOptions[1] ?? ''}/`;
			optionTokens = splitOptions(regexWithOptions[2] ?? '');
		} else {
			dollar = text.lastIndexOf('$');
			if (dollar !== -1) {
				pattern = text.slice(0, dollar);
				optionTokens = splitOptions(text.slice(dollar + 1));
			}
		}
	} else {
		dollar = text.indexOf('$');
		if (dollar !== -1) {
			pattern = text.slice(0, dollar);
			optionTokens = splitOptions(text.slice(dollar + 1));
		}
	}
	if (!pattern) return undefined;

	let important = false;
	let matchCase = false;
	let thirdParty: boolean | undefined;
	let badfilter = false;
	const resourceTypes = new Set<AdblockResourceType>();
	const excludedTypes = new Set<AdblockResourceType>();
	const domains: DomainCondition = { include: [], exclude: [] };

	for (const token of optionTokens) {
		const lower = token.toLowerCase();
		if (lower === 'badfilter') {
			badfilter = true;
			continue;
		}
		if (lower === 'important') {
			important = true;
			continue;
		}
		if (lower === 'match-case') {
			matchCase = true;
			continue;
		}
		if (lower === 'third-party' || lower === '3p') {
			thirdParty = true;
			continue;
		}
		if (lower === 'first-party' || lower === '1p' || lower === '~third-party') {
			thirdParty = false;
			continue;
		}
		if (lower.startsWith('domain=')) {
			const value = token.slice(token.indexOf('=') + 1);
			let parsedDomain = false;
			for (const part of value.split('|')) {
				const trimmed = part.trim();
				if (!trimmed) continue;
				const negated = trimmed.startsWith('~');
				const host = normalizeHostname(negated ? trimmed.slice(1) : trimmed);
				if (!host) return undefined;
				parsedDomain = true;
				if (negated) domains.exclude.push(host);
				else domains.include.push(host);
			}
			if (!parsedDomain) return undefined;
			continue;
		}
		const negatedType = lower.startsWith('~');
		const typeName = negatedType ? lower.slice(1) : lower;
		if (typeName === 'all') {
			for (const type of allResourceTypes) {
				if (negatedType) excludedTypes.add(type);
				else resourceTypes.add(type);
			}
			continue;
		}
		const type = resourceTypeAliases[typeName];
		if (type) {
			if (negatedType) excludedTypes.add(type);
			else resourceTypes.add(type);
			continue;
		}
		return undefined;
	}

	const normalizedOptions = optionTokens
		.filter((token) => token.toLowerCase() !== 'badfilter')
		.map((token) => token.toLowerCase())
		.sort();
	const key = `${exception ? '@@' : ''}${pattern.toLowerCase()}$${normalizedOptions.join(',')}`;
	const options: NetworkRuleOptions = {
		exception,
		important,
		matchCase,
		resourceTypes,
		excludedTypes,
		domains,
		key,
	};
	if (thirdParty !== undefined) options.thirdParty = thirdParty;

	if (pattern.length >= 2 && pattern.startsWith('/') && pattern.endsWith('/')) {
		const body = pattern.slice(1, -1);
		if (!body) return undefined;
		let regex: RegExp;
		try {
			regex = new RegExp(body, matchCase ? '' : 'i');
		} catch {
			return undefined;
		}
		return { options, regex, pattern, badfilter };
	}

	const hostMatch = pureHostPattern.exec(pattern);
	if (hostMatch) {
		const host = normalizeHostname(hostMatch[1] ?? '');
		if (!host) return undefined;
		return { options, regex: null, host, pattern, badfilter };
	}

	const regex = patternToRegex(pattern, matchCase);
	if (!regex) return undefined;
	return { options, regex, pattern, badfilter };
}

export function keywordForRule(rule: CompiledNetworkRule): string | undefined {
	const isRegex =
		rule.pattern.length >= 2 && rule.pattern.startsWith('/') && rule.pattern.endsWith('/');
	return patternKeyword(isRegex ? rule.pattern.slice(1, -1) : rule.pattern, isRegex);
}
