import { storage } from '../shared/storage';
import {
	availableThemeNames,
	readCustomThemes,
	resolveThemeDefinition,
	resolveThemeName,
} from './custom-themes';
import {
	backgroundModes,
	customBackgroundImage,
	defaultSolidColor,
	defaultSolidLightColor,
	isBase64ImageDataUrl,
	isLightThemeColor,
	normalizeThemeColor,
	resolveBackgroundMode,
	themeBackground,
	themeForScheme,
	themeNames,
	themeScheme,
	type BackgroundMode,
	type ResolvedTheme,
	type ThemeDefinition,
	type ThemeScheme,
} from './theme-presets';
import { activeThemeScheme } from './theme-mode';

export { activeThemeScheme };

export const defaultImagePlaceholder = 'https://example.com/background.jpg';

export function wallpaperTheme(value = storage.theme): string {
	return resolveThemeName(value);
}

export function wallpaperBackground(value = storage.themeBackground): BackgroundMode {
	return resolveBackgroundMode(value);
}

export function wallpaperImage(value = storage.themeImage): string | undefined {
	return customBackgroundImage(value);
}

export function wallpaperColor(value = storage.themeColor, fallback = defaultSolidColor) {
	return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)
		? value.toLowerCase()
		: normalizeThemeColor(fallback);
}

export function isLightColor(value: string): boolean {
	return isLightThemeColor(wallpaperColor(value));
}

export interface WallpaperStyle {
	name: string;
	theme: ResolvedTheme;
	scheme: ThemeScheme;
	mode: BackgroundMode;
	color: string;
	image?: string;
	overlay?: string;
	background: string;
	ink: string;
	muted: string;
	textShadow: boolean;
	light: boolean;
}

export function backgroundCss(
	style: Pick<WallpaperStyle, 'color' | 'overlay' | 'image'>,
	image: string | undefined,
): string {
	return themeBackground({ background: { image, color: style.color, overlay: style.overlay } });
}

function solidColor(
	scheme: ThemeScheme,
	darkValue: string | undefined,
	lightValue: string | undefined,
	darkFallback: string,
	lightFallback: string,
): string {
	return scheme === 'light'
		? wallpaperColor(lightValue, lightFallback)
		: wallpaperColor(darkValue, darkFallback);
}

export function styleForTheme(
	theme: ThemeDefinition,
	colorValue = storage.themeColor,
	mode = wallpaperBackground(),
	imageValue = storage.themeImage,
	scheme: ThemeScheme = activeThemeScheme(),
	lightColorValue = storage.themeColorLight,
): WallpaperStyle {
	const solidMode = mode === 'Solid color';
	const editableDefault = mode === 'Default' && theme.editableColor === true;
	const solid = solidMode || editableDefault;
	const resolvedTheme = themeForScheme(theme, scheme);
	const color = solid
		? solidColor(
				scheme,
				colorValue,
				lightColorValue,
				solidMode ? defaultSolidColor : resolvedTheme.background.color,
				solidMode ? defaultSolidLightColor : resolvedTheme.background.color,
			)
		: resolvedTheme.background.color;
	const image = solid
		? undefined
		: ((mode === 'Custom' ? wallpaperImage(imageValue) : undefined) ??
			resolvedTheme.background.image);
	const overlay = solid ? undefined : resolvedTheme.background.overlay;
	const light = solid ? isLightColor(color) : themeScheme(resolvedTheme) === 'light';
	const hasImage = Boolean(image);
	const ink = solid
		? light
			? '#000000'
			: isLightColor(normalizeThemeColor(resolvedTheme.ink))
				? resolvedTheme.ink
				: '#f6f3fa'
		: resolvedTheme.ink;
	const muted = solid
		? light
			? '#000000'
			: isLightColor(normalizeThemeColor(resolvedTheme.muted))
				? resolvedTheme.muted
				: '#c3c1ce'
		: resolvedTheme.muted;
	return {
		name: resolvedTheme.name,
		theme: resolvedTheme,
		scheme,
		mode,
		color,
		image,
		overlay,
		background: backgroundCss({ color, overlay }, image),
		ink,
		muted,
		textShadow:
			!resolvedTheme.flatText && (hasImage || (!light && resolvedTheme.textShadow !== false)),
		light,
	};
}

export function wallpaperStyle(name = wallpaperTheme()): WallpaperStyle {
	return styleForTheme(resolveThemeDefinition(name));
}

export function wallpaperControls(changed: () => void) {
	const theme = document.createElement('select');
	theme.setAttribute('aria-label', 'Theme');
	let optionsKey = '';
	function syncThemeOptions() {
		const names = availableThemeNames();
		const customNames = readCustomThemes().map((item) => item.name);
		const key = names.join('\u0000');
		if (key === optionsKey) return;
		optionsKey = key;
		const previous = theme.value;
		theme.replaceChildren();
		const included = document.createElement('optgroup');
		included.label = 'Included themes';
		for (const name of themeNames) included.append(new Option(name, name));
		theme.append(included);
		if (customNames.length) {
			const custom = document.createElement('optgroup');
			custom.label = 'Custom themes';
			for (const name of customNames) custom.append(new Option(name, name));
			theme.append(custom);
		}
		theme.value = names.includes(previous) ? previous : (names[0] ?? '');
	}
	syncThemeOptions();

	const mode = document.createElement('select');
	mode.setAttribute('aria-label', 'Background');
	for (const choice of backgroundModes) mode.add(new Option(choice));

	const image = document.createElement('input');
	image.type = 'text';
	image.setAttribute('aria-label', 'Background image URL');
	image.placeholder = defaultImagePlaceholder;
	image.onchange = () => {
		storage.themeImage = image.value.trim();
		changed();
	};

	const color = document.createElement('input');
	color.type = 'color';
	color.setAttribute('aria-label', 'Solid color');
	color.oninput = () => {
		const key = activeThemeScheme() === 'light' ? 'themeColorLight' : 'themeColor';
		storage[key] = wallpaperColor(color.value);
		changed();
	};

	function sync() {
		syncThemeOptions();
		const name = wallpaperTheme();
		const choice = wallpaperBackground();
		theme.value = name;
		mode.value = choice;
		if (document.activeElement !== image) {
			const storedImage = storage.themeImage ?? '';
			if (isBase64ImageDataUrl(storedImage.trim())) {
				image.value = '';
				image.placeholder = 'Uploaded image';
			} else {
				image.value = storedImage;
				image.placeholder = defaultImagePlaceholder;
			}
		}
		if (document.activeElement !== color) {
			const scheme = activeThemeScheme();
			const resolved = themeForScheme(resolveThemeDefinition(name), scheme);
			const fallback =
				choice === 'Solid color'
					? scheme === 'light'
						? defaultSolidLightColor
						: defaultSolidColor
					: resolved.background.color;
			color.value = wallpaperColor(
				scheme === 'light' ? storage.themeColorLight : storage.themeColor,
				fallback,
			);
		}
	}

	theme.onchange = () => {
		storage.theme = theme.value;
		sync();
		changed();
	};
	mode.onchange = () => {
		storage.themeBackground = mode.value;
		sync();
		changed();
	};

	sync();
	return { theme, mode, image, color, sync };
}
