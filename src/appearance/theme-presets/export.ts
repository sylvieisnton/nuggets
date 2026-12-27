import { defaultTheme, resolveTheme, themeNames, themes, type ThemeName } from './bundled';
import { toThemeData } from './looks';
import type { ThemeData, ThemeDefinition } from './types';

export const themeSchemaVersion = 2;

export interface ThemeExport {
	version: number;
	defaultTheme: ThemeName;
	themes: ThemeData[];
}

export function exportTheme(name: string): ThemeData {
	return toThemeData(themes[resolveTheme(name)]);
}

export function exportThemes(extraThemes: readonly ThemeDefinition[] = []): ThemeExport {
	return {
		version: themeSchemaVersion,
		defaultTheme,
		themes: [...themeNames.map((name) => exportTheme(name)), ...extraThemes.map(toThemeData)],
	};
}

export function exportThemesJson(extraThemes: readonly ThemeDefinition[] = []): string {
	return JSON.stringify(exportThemes(extraThemes), null, 2);
}

export interface CustomThemeExport {
	version: number;
	themes: ThemeData[];
}

export function exportCustomThemes(customThemes: readonly ThemeDefinition[]): CustomThemeExport {
	return { version: themeSchemaVersion, themes: customThemes.map(toThemeData) };
}

export function exportCustomThemesJson(customThemes: readonly ThemeDefinition[]): string {
	return JSON.stringify(exportCustomThemes(customThemes), null, 2);
}
