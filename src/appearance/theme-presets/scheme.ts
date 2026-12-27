import { isLightThemeColor, normalizeThemeColor } from './color';
import {
	defaultThemeMode,
	themeModes,
	type ResolvedTheme,
	type ThemeDefinition,
	type ThemeLook,
	type ThemeMode,
	type ThemeScheme,
} from './types';

export function isThemeMode(value: unknown): value is ThemeMode {
	return typeof value === 'string' && (themeModes as readonly string[]).includes(value);
}

export function resolveThemeMode(value: string | undefined): ThemeMode {
	return isThemeMode(value) ? value : defaultThemeMode;
}

export function systemThemeScheme(): ThemeScheme {
	if (typeof matchMedia !== 'function') return 'dark';
	return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveThemeScheme(
	mode: string | undefined,
	systemScheme: ThemeScheme = systemThemeScheme(),
): ThemeScheme {
	const resolved = resolveThemeMode(mode);
	return resolved === 'system' ? systemScheme : resolved;
}

export function themeScheme(look: Pick<ThemeLook, 'background' | 'chrome'>): ThemeScheme {
	if (look.chrome) return look.chrome.scheme;
	return isLightThemeColor(normalizeThemeColor(look.background.color)) ? 'light' : 'dark';
}

export function themeForScheme(theme: ThemeDefinition, scheme: ThemeScheme): ResolvedTheme {
	return {
		...theme[scheme],
		name: theme.name,
		...(theme.editableColor !== undefined && { editableColor: theme.editableColor }),
	};
}
