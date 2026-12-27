export type AdblockMode = 'off' | 'basic' | 'optimal' | 'complete';

export type AdblockRequestContext = {
	sourceUrl?: string;
	destination?: string;
	isIframe?: boolean;
	isSubframe?: boolean;
	topLevel?: boolean;
	isTopLevel?: boolean;
};

export type AdblockResourceType =
	| 'document'
	| 'subdocument'
	| 'script'
	| 'image'
	| 'stylesheet'
	| 'font'
	| 'media'
	| 'object'
	| 'xmlhttprequest'
	| 'ping'
	| 'websocket'
	| 'popup'
	| 'other';

export type AdblockEngineStats = {
	networkRules: number;
	cosmeticRules: number;
};

export type DomainCondition = {
	include: string[];
	exclude: string[];
};

export type NetworkRuleOptions = {
	exception: boolean;
	important: boolean;
	matchCase: boolean;
	thirdParty?: boolean;
	resourceTypes: Set<AdblockResourceType>;
	excludedTypes: Set<AdblockResourceType>;
	domains: DomainCondition;
	key: string;
};

export type CompiledNetworkRule = {
	options: NetworkRuleOptions;
	regex: RegExp | null;
	host?: string;
	pattern: string;
};

export type SpecificCosmeticRule = {
	selector: string;
	exclude: string[];
};

export type CosmeticMarker = '##' | '#@#';

export type ParsedCosmetic =
	| { kind: 'generic'; selector: string }
	| { kind: 'specific'; selector: string; include: string[]; exclude: string[] }
	| { kind: 'generic-exception'; selector: string }
	| { kind: 'specific-exception'; selector: string; include: string[]; exclude: string[] }
	| { kind: 'skip' };
