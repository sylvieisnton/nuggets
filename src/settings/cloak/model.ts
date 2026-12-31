import { leaveConfirmKey } from '../leave-guard';
import { bundledAsset } from '../../shared/bundled-asset';
import { isStoredImageDataUrl } from '../../shared/image-data';
import { storage } from '../../shared/storage';

export const cloakTabDisguiseKey = 'cloakTabDisguise';
export const cloakTabPresetKey = 'cloakTabPreset';
export const cloakTabTitleKey = 'cloakTabTitle';
export const cloakTabSiteUrlKey = 'cloakTabSiteUrl';
export const cloakTabSiteIconKey = 'cloakTabSiteIcon';
export const cloakTabAwayOnlyKey = 'cloakTabAwayOnly';
export const cloakPanicEnabledKey = 'cloakPanicEnabled';
export const cloakPanicComboKey = 'cloakPanicCombo';
export const cloakPanicUrlKey = 'cloakPanicUrl';

export const cloakSettingKeys = [
	cloakTabDisguiseKey,
	cloakTabPresetKey,
	cloakTabTitleKey,
	cloakTabSiteUrlKey,
	cloakTabSiteIconKey,
	cloakTabAwayOnlyKey,
	cloakPanicEnabledKey,
	cloakPanicComboKey,
	cloakPanicUrlKey,
	leaveConfirmKey,
] as const;

export const maxCloakTitleLength = 80;
export const defaultCloakTitle = 'Google Docs';
export const defaultPanicCombo = 'Alt+Q';
export const defaultPanicUrl = 'https://www.google.com/';

export const customPresetId = 'custom';
export const customPresetLabel = 'Custom';

export type CloakPresetId = 'docs' | 'class' | 'canvas';

export type CloakPreset = {
	id: CloakPresetId;
	label: string;
	src: string;
};

export const cloakPresets: readonly CloakPreset[] = [
	{ id: 'docs', label: 'Google Docs', src: bundledAsset('/cloak/docs.png') },
	{ id: 'class', label: 'Google Classroom', src: bundledAsset('/cloak/class.png') },
	{ id: 'canvas', label: 'Canvas', src: bundledAsset('/cloak/canvas.png') },
];

export const cloakKeywords =
	'privacy tab disguise preset copy from a site site url website favicon only when i switch away panic key panic key combo panic url shortcut combo url leave redirect cover hide confirm before leaving close reload prompt open in about:blank blank tab';

export function cloakMatchesQuery(query: string): boolean {
	return !query || `Privacy ${cloakKeywords}`.toLowerCase().includes(query);
}

export function isCloakPresetId(value: unknown): value is CloakPresetId {
	return cloakPresets.some((preset) => preset.id === value);
}

export function normalizeCloakTitle(value: unknown): string {
	if (typeof value !== 'string') return '';
	return value
		.replace(/[\r\n\t]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, maxCloakTitleLength);
}

export type TabDisguiseSettings = {
	enabled: boolean;
	awayOnly: boolean;
	preset: CloakPresetId | typeof customPresetId;
	customTitle: string;
	siteIcon: string | undefined;
};

export type StorageLike = Record<string, string | undefined>;

export function isValidCloakSiteIcon(value: unknown): value is string {
	return isStoredImageDataUrl(value);
}

export function readCloakSiteIcon(source: StorageLike = storage): string | undefined {
	const value = source[cloakTabSiteIconKey];
	return isValidCloakSiteIcon(value) ? value : undefined;
}

export function normalizeSiteUrl(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	const hasScheme =
		/^[a-z][a-z\d+.-]*:/i.test(trimmed) && !/^[^/?#]+:\d+(?:[/?#]|$)/.test(trimmed);
	const candidate = hasScheme ? trimmed : `https://${trimmed}`;
	let url: URL;
	try {
		url = new URL(candidate);
	} catch {
		return undefined;
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
	if (!url.hostname || url.username || url.password) return undefined;
	return url.href;
}

export function readCloakSiteUrl(source: StorageLike = storage): string {
	return normalizeSiteUrl(source[cloakTabSiteUrlKey]) ?? '';
}

export function readTabDisguiseSettings(source: StorageLike = storage): TabDisguiseSettings {
	const storedPreset = source[cloakTabPresetKey];
	const preset: CloakPresetId | typeof customPresetId =
		storedPreset === customPresetId || isCloakPresetId(storedPreset)
			? storedPreset
			: cloakPresets[0].id;
	return {
		enabled: source[cloakTabDisguiseKey] === 'on',
		awayOnly: source[cloakTabAwayOnlyKey] === 'on',
		preset,
		customTitle: normalizeCloakTitle(source[cloakTabTitleKey]),
		siteIcon: readCloakSiteIcon(source),
	};
}

export type ResolvedTabDisguise = {
	title: string;
	src: string;
};

export function resolveTabDisguise(settings: TabDisguiseSettings): ResolvedTabDisguise {
	const preset = cloakPresets.find((item) => item.id === settings.preset);
	if (preset) return { title: preset.label, src: preset.src };
	return {
		title: settings.customTitle || defaultCloakTitle,
		src: settings.siteIcon ?? cloakPresets[0].src,
	};
}

export function validatePanicUrl(value: string): string | undefined {
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	try {
		const url = new URL(trimmed);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
		return url.href;
	} catch {
		return undefined;
	}
}

export function isValidPanicUrl(value: string): boolean {
	return validatePanicUrl(value) !== undefined;
}
