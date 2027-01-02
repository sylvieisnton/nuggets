import { scrambleFamily } from '../shared/build-secrets';
import '@fontsource-variable/inter';
import { storage } from '../shared/storage';
import {
	deriveAccent,
	isTheme,
	resolveChrome,
	type BackgroundMode,
	type ResolvedTheme,
} from './theme-presets';
import { wallpaperStyle, type WallpaperStyle } from './wallpaper';

export {
	accentTextColor,
	backgroundModes,
	customBackgroundImage,
	defaultSolidColor,
	defaultSolidLightColor,
	defaultTheme,
	defaultThemeMode,
	deriveAccent,
	deriveChrome,
	exportCustomThemes,
	exportCustomThemesJson,
	exportTheme,
	exportThemes,
	exportThemesJson,
	isBackgroundMode,
	isBase64ImageDataUrl,
	isLightThemeColor,
	isTheme,
	isThemeMode,
	isThemeScheme,
	maxBackgroundDataUrlLength,
	resolveBackgroundMode,
	resolveChrome,
	resolveLooks,
	resolveTheme,
	resolveThemeMode,
	resolveThemeScheme,
	systemThemeScheme,
	themeAliases,
	themeBackground,
	themeForScheme,
	themeModeKey,
	themeModeLabels,
	themeModes,
	themeNames,
	themeScheme,
	themeSchemaVersion,
	themeSchemes,
	themes,
	toThemeData,
} from './theme-presets';
export type {
	BackgroundMode,
	CustomThemeExport,
	ResolvedTheme,
	ThemeBackground,
	ThemeChrome,
	ThemeData,
	ThemeDefinition,
	ThemeExport,
	ThemeLook,
	ThemeLookData,
	ThemeMode,
	ThemeName,
	ThemeScheme,
} from './theme-presets';
export { activeThemeScheme, readThemeMode, saveThemeMode } from './theme-mode';

export const accents = {
	Peach: '#ff9362',
	Blue: '#6ea8fe',
	Mint: '#67d6b0',
	Lavender: '#b69cff',
} as const;

type AccentName = keyof typeof accents;

export function isAccent(value: string | undefined): value is AccentName {
	return typeof value === 'string' && Object.hasOwn(accents, value);
}

export function accentColor(value: string | undefined): string | undefined {
	return isAccent(value) ? accents[value] : undefined;
}

const fonts = "'Inter Variable', sans-serif";
const defaultFont = scrambleFamily ? `'${scrambleFamily}', ${fonts}` : fonts;
const defaultAccent = accents.Peach;

type AccentContext = { color?: string; mode?: BackgroundMode };

function accentForTheme(
	theme: ResolvedTheme,
	value = storage.accent,
	context: AccentContext = {},
): string {
	const override = isTheme(theme.name) ? accentColor(value) : undefined;
	if (override) return override;
	const editableSolid = theme.editableColor === true || context.mode === 'Solid color';
	if (editableSolid && context.color) return deriveAccent(context.color);
	return theme.accent ?? defaultAccent;
}

export function activeAccent(value = storage.accent): string {
	const style = wallpaperStyle();
	return accentForTheme(style.theme, value, { color: style.color, mode: style.mode });
}

export function applyActiveTheme(style: WallpaperStyle = wallpaperStyle()) {
	const root = document.documentElement;
	const accent = accentForTheme(style.theme, storage.accent, {
		color: style.color,
		mode: style.mode,
	});
	const chrome = resolveChrome(style.theme, style.color, accent);
	const properties = {
		'--font': defaultFont,
		'--accent': accent,
		'--page-background': chrome.page,
		'--edge': chrome.edge,
		'--chrome-strip': chrome.strip,
		'--chrome-surface': chrome.surface,
		'--chrome-well': chrome.well,
		'--chrome-menu': chrome.menu,
		'--chrome-selected': chrome.selected,
		'--chrome-hover': chrome.hover,
		'--chrome-line': chrome.line,
		'--chrome-text': chrome.text,
		'--chrome-muted': chrome.muted,
		'--backdrop': chrome.backdrop,
		'--panel-shadow': chrome.panelShadow,
		'--chrome-on-accent': chrome.onAccent,
		'--wallpaper-light-well': `color-mix(in srgb, ${chrome.well} 12%, white)`,
		'--wallpaper-light-surface': `color-mix(in srgb, ${chrome.surface} 16%, white)`,
		'--wallpaper-light-selected': `color-mix(in srgb, ${chrome.selected} 24%, white)`,
		'--select-arrow': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 4.5 6 8l3.5-3.5' fill='none' stroke='${encodeURIComponent(chrome.muted)}' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`,
		'color-scheme': chrome.scheme,
	};
	for (const [property, value] of Object.entries(properties))
		root.style.setProperty(property, value);
	root.dataset.chromeScheme = chrome.scheme;

	const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
	if (meta) meta.content = style.theme.chromeColor ?? chrome.strip;
}
