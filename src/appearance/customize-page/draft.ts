import {
	customBackgroundImage,
	isLightThemeColor,
	normalizeThemeColor,
	themeForScheme,
	type ThemeDefinition,
	type ThemeLook,
} from '../theme-presets';
import { resolveThemeDefinition, type CustomThemeFields } from '../custom-themes';
import { activeThemeScheme } from '../theme-mode';
import { activeAccent } from '../themes';
import { wallpaperTheme } from '../wallpaper';

export type Draft = {
	name: string;
	background: string;
	image: string;
	accent: string;
	imageData: string | undefined;
	editingName: string | undefined;
	loaded: CustomThemeFields | undefined;
	active: boolean;
};

export function newDraft(): Draft {
	const current = themeForScheme(resolveThemeDefinition(wallpaperTheme()), activeThemeScheme());
	return {
		name: '',
		background: normalizeThemeColor(current.background.color),
		image: '',
		accent: normalizeThemeColor(activeAccent()),
		imageData: undefined,
		editingName: undefined,
		loaded: undefined,
		active: false,
	};
}

export function draftTheme(draft: Draft): ThemeDefinition {
	const color = normalizeThemeColor(draft.background);
	const rawImage = draft.image.trim() || draft.imageData || '';
	const image = rawImage ? customBackgroundImage(rawImage) : undefined;
	const light = isLightThemeColor(color);
	const look: ThemeLook = {
		background: { color, ...(image && { image }) },
		accent: normalizeThemeColor(draft.accent),
		ink: light ? '#171923' : '#f6f3fa',
		muted: light ? '#5b5e6c' : '#c3c1ce',
		textShadow: !light,
	};
	return { name: draft.name.trim() || 'Custom theme', dark: look, light: look };
}
