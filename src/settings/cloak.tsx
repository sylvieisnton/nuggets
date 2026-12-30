import './cloak.scss';

export {
	cloakTabDisguiseKey,
	cloakTabPresetKey,
	cloakTabTitleKey,
	cloakTabSiteUrlKey,
	cloakTabSiteIconKey,
	cloakTabAwayOnlyKey,
	cloakPanicEnabledKey,
	cloakPanicComboKey,
	cloakPanicUrlKey,
	cloakSettingKeys,
	maxCloakTitleLength,
	defaultCloakTitle,
	defaultPanicCombo,
	defaultPanicUrl,
	customPresetId,
	customPresetLabel,
	cloakPresets,
	cloakKeywords,
	cloakMatchesQuery,
	isCloakPresetId,
	normalizeCloakTitle,
	normalizeSiteUrl,
	isValidCloakSiteIcon,
	readCloakSiteIcon,
	readCloakSiteUrl,
	readTabDisguiseSettings,
	resolveTabDisguise,
	validatePanicUrl,
	isValidPanicUrl,
} from './cloak/model';
export type {
	CloakPresetId,
	CloakPreset,
	TabDisguiseSettings,
	ResolvedTabDisguise,
} from './cloak/model';
export {
	isModifierOnly,
	normalizeComboKey,
	comboFromEvent,
	parseCombo,
	comboDisplay,
	comboMatches,
} from './cloak/combo';
export type { ComboEvent } from './cloak/combo';
export { readPanicKeyConfig, silenceMedia, triggerPanic } from './cloak/panic';
export type { PanicKeyConfig, PanicActionOptions } from './cloak/panic';
export { canOpenAboutBlank, openInAboutBlank } from './cloak/about-blank';
export { watchCloakFrame } from './cloak/tab-frames';
export { applyCloak, isCloakAway, initCloak } from './cloak/tab-disguise';
export { fetchSiteDisguise, siteLookupTimeoutMs } from './cloak/site';
export type { SiteDisguise, SiteLookupOptions } from './cloak/site';
export { CloakSettings, renderCloakSettings } from './cloak/settings';
