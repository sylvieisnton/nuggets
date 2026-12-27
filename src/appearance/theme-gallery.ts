import { readCustomThemes, resolveThemeDefinition } from './custom-themes';
import { needsProxy, resolveBackgroundImage } from './theme-background';
import { themeNames, type ThemeDefinition } from './theme-presets';

export interface ThemeGalleryItem {
	name: string;
	theme: ThemeDefinition;
	custom: boolean;
}

export function themeGalleryItems(
	customThemes: readonly ThemeDefinition[] = readCustomThemes(),
): ThemeGalleryItem[] {
	const included: ThemeGalleryItem[] = themeNames.map((name) => ({
		name,
		theme: resolveThemeDefinition(name),
		custom: false,
	}));
	const custom: ThemeGalleryItem[] = customThemes.map((theme) => ({
		name: theme.name,
		theme,
		custom: true,
	}));
	return [...included, ...custom];
}

export function gallerySignature(items: readonly ThemeGalleryItem[]): string {
	return JSON.stringify(items.map((item) => [item.name, item.custom, item.theme]));
}

export async function resolveThemePreviewImage(
	image: string | undefined,
): Promise<string | undefined> {
	if (!image) return undefined;
	if (!needsProxy(image)) return image;
	try {
		return await resolveBackgroundImage(image);
	} catch {
		return undefined;
	}
}
