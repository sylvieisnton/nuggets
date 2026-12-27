import type { SiteSettings } from './site-settings';
import { defaultZoom } from './zoom';

export function siteControlAvailability(isPrivate: boolean): {
	persist: boolean;
	canToggleAdblock: boolean;
	canReset: boolean;
} {
	return {
		persist: !isPrivate,
		canToggleAdblock: !isPrivate,
		canReset: !isPrivate,
	};
}

export function effectiveSiteSettings(
	saved: SiteSettings,
	live: { zoom: number; muted: boolean },
	isPrivate: boolean,
): SiteSettings {
	if (!isPrivate) return saved;
	return {
		...saved,
		zoom: live.zoom,
		muted: live.muted,
		customized:
			Boolean(saved.host) &&
			(live.zoom !== defaultZoom || live.muted || !saved.adblockEnabled),
	};
}
