import type { AdblockMode } from '../engine/types';

export type AdblockFilterList = {
	id: string;
	name: string;
	url: string;
	description: string;
	defaultEnabled: boolean;
};

export const adblockFilterLists: readonly AdblockFilterList[] = [
	{
		id: 'ublock-filters',
		name: 'uBlock filters – Ads',
		url: 'https://ublockorigin.github.io/uAssets/filters/filters.txt',
		description: "uBlock Origin's own list of ad and annoyance filters.",
		defaultEnabled: true,
	},
	{
		id: 'easylist',
		name: 'EasyList',
		url: 'https://easylist.to/easylist/easylist.txt',
		description: 'The classic community filter list for web advertising.',
		defaultEnabled: true,
	},
	{
		id: 'easyprivacy',
		name: 'EasyPrivacy',
		url: 'https://easylist.to/easylist/easyprivacy.txt',
		description: 'Blocks analytics, tracking pixels, and privacy-invasive requests.',
		defaultEnabled: true,
	},
	{
		id: 'ublock-badware',
		name: 'uBlock filters – Badware risks',
		url: 'https://ublockorigin.github.io/uAssets/filters/badware.txt',
		description: 'Blocks known malware, scam, and deceptive download domains.',
		defaultEnabled: true,
	},
	{
		id: 'ublock-unbreak',
		name: 'uBlock filters – Unbreak',
		url: 'https://ublockorigin.github.io/uAssets/filters/unbreak.txt',
		description: 'Fixes pages broken by network or cosmetic filtering.',
		defaultEnabled: true,
	},
	{
		id: 'ublock-privacy',
		name: 'uBlock filters – Privacy',
		url: 'https://ublockorigin.github.io/uAssets/filters/privacy.txt',
		description: 'Extra protections against privacy-invasive tracking.',
		defaultEnabled: false,
	},
	{
		id: 'ublock-quick-fixes',
		name: 'uBlock filters – Quick fixes',
		url: 'https://ublockorigin.github.io/uAssets/filters/quick-fixes.txt',
		description: 'Fast-updating fixes for newly broken or noisy sites.',
		defaultEnabled: false,
	},
	{
		id: 'ublock-cookies',
		name: 'uBlock filters – Cookies',
		url: 'https://ublockorigin.github.io/uAssets/filters/annoyances-cookies.txt',
		description: 'Hides cookie banners and consent notices.',
		defaultEnabled: false,
	},
];

export const adblockModes: readonly {
	id: AdblockMode;
	label: string;
	description: string;
}[] = [
	{
		id: 'off',
		label: 'No filtering',
		description: 'Disables all ad and tracker filtering.',
	},
	{
		id: 'basic',
		label: 'Basic',
		description: 'Blocks network requests from filter lists.',
	},
	{
		id: 'optimal',
		label: 'Optimal',
		description: 'Blocks network requests and hides page-specific ads.',
	},
	{
		id: 'complete',
		label: 'Complete',
		description: 'Blocks network requests and hides page-specific and generic ads.',
	},
];

export const validModes: readonly AdblockMode[] = ['off', 'basic', 'optimal', 'complete'];

export const defaultEnabledLists = (): string[] =>
	adblockFilterLists.filter((list) => list.defaultEnabled).map((list) => list.id);
