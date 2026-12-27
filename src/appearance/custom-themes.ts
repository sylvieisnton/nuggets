import { storage } from '../shared/storage';
import {
	customBackgroundImage,
	defaultTheme,
	isLightThemeColor,
	isTheme,
	normalizeThemeColor,
	resolveLooks,
	themeAliases,
	themeNames,
	themes,
	themeSchemaVersion,
	toThemeData,
	type ThemeChrome,
	type ThemeDefinition,
	type ThemeLook,
} from './theme-presets';
import { isRecord } from '../shared/utils';

export const customThemesKey = 'customThemes';

export const maxThemeNameLength = 40;

const lightInk = '#171923';
const darkInk = '#f6f3fa';
const lightMuted = '#5b5e6c';
const darkMuted = '#c3c1ce';
const colorPattern = /^#([\da-f]{3}|[\da-f]{6})$/i;

interface CustomThemeInput {
	name: string;
	background: string;
	image?: string;
	accent: string;
}

function nameError(value: unknown): string | undefined {
	if (typeof value !== 'string' || !value.trim()) return 'Enter a theme name.';
	if (/[\u0000-\u001f\u007f]/.test(value)) return 'Theme name cannot contain control characters.';
	const name = value.trim();
	if (name.length > maxThemeNameLength) {
		return `Theme name must be ${maxThemeNameLength} characters or fewer.`;
	}
	if (name === '__proto__' || Object.hasOwn(Object.prototype, name)) {
		return 'Theme name is reserved.';
	}
	const lower = name.toLowerCase();
	if (themeNames.some((theme) => theme.toLowerCase() === lower)) {
		return 'Theme name is already used by an included theme.';
	}
	if (Object.keys(themeAliases).some((alias) => alias.toLowerCase() === lower)) {
		return 'Theme name is reserved.';
	}
	return undefined;
}

function storedColor(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return colorPattern.test(trimmed) ? normalizeThemeColor(trimmed) : undefined;
}

function parseColor(value: string, label: string): string {
	const color = storedColor(value);
	if (!color) throw new Error(`${label} must be a 3- or 6-digit hex color.`);
	return color;
}

function optionalColor(value: unknown): string | undefined {
	return storedColor(value);
}

function chromeField(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim() ? value : undefined;
}

function readChrome(value: unknown): ThemeChrome | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const record = value as Record<string, unknown>;
	const scheme = record.scheme;
	if (scheme !== 'dark' && scheme !== 'light') return undefined;
	const page = chromeField(record.page);
	const edge = chromeField(record.edge);
	const strip = chromeField(record.strip);
	const surface = chromeField(record.surface);
	const well = chromeField(record.well);
	const menu = chromeField(record.menu);
	const selected = chromeField(record.selected);
	const hover = chromeField(record.hover);
	const line = chromeField(record.line);
	const text = chromeField(record.text);
	const muted = chromeField(record.muted);
	const backdrop = chromeField(record.backdrop);
	const panelShadow = chromeField(record.panelShadow);
	const onAccent = chromeField(record.onAccent);
	if (
		!page ||
		!edge ||
		!strip ||
		!surface ||
		!well ||
		!menu ||
		!selected ||
		!hover ||
		!line ||
		!text ||
		!muted ||
		!backdrop ||
		!panelShadow ||
		!onAccent
	) {
		return undefined;
	}
	return {
		scheme,
		page,
		edge,
		strip,
		surface,
		well,
		menu,
		selected,
		hover,
		line,
		text,
		muted,
		backdrop,
		panelShadow,
		onAccent,
	};
}

function readLook(record: Record<string, unknown>): ThemeLook | undefined {
	const backgroundRecord = isRecord(record.background) ? record.background : {};
	const color = storedColor(backgroundRecord.color);
	if (!color) return undefined;
	const image = customBackgroundImage(
		typeof backgroundRecord.image === 'string' ? backgroundRecord.image : undefined,
	);

	const light = isLightThemeColor(color);
	const accent =
		record.accent === undefined ? themes[defaultTheme].dark.accent : storedColor(record.accent);
	if (!accent) return undefined;
	const ink = record.ink === undefined ? (light ? lightInk : darkInk) : storedColor(record.ink);
	if (!ink) return undefined;
	const muted =
		record.muted === undefined ? (light ? lightMuted : darkMuted) : storedColor(record.muted);
	if (!muted) return undefined;
	const chrome = readChrome(record.chrome);
	const chromeColor = optionalColor(record.chromeColor);

	return {
		background: { color, ...(image && { image }) },
		accent,
		ink,
		muted,
		textShadow: typeof record.textShadow === 'boolean' ? record.textShadow : !light,
		...(chromeColor && { chromeColor }),
		...(chrome && { chrome }),
	};
}

function readStoredTheme(value: unknown): ThemeDefinition | undefined {
	if (!isRecord(value) || nameError(value.name)) return undefined;
	const flat = !isRecord(value.dark) && !isRecord(value.light);
	const looks = flat
		? { dark: value, light: value }
		: resolveLooks(
				isRecord(value.dark) ? value.dark : {},
				isRecord(value.light) ? value.light : {},
			);
	const dark = readLook(looks.dark);
	const light = readLook(looks.light);
	if (!dark || !light) return undefined;
	return {
		name: (value.name as string).trim(),
		...(typeof value.editableColor === 'boolean' && { editableColor: value.editableColor }),
		dark,
		light,
	};
}

export function normalizeCustomTheme(value: unknown): ThemeDefinition | undefined {
	return readStoredTheme(value);
}

export function readCustomThemes(): ThemeDefinition[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(storage[customThemesKey] ?? 'null');
	} catch {
		return [];
	}
	if (!Array.isArray(parsed)) return [];
	const result: ThemeDefinition[] = [];
	const seen = new Set<string>();
	for (const entry of parsed) {
		const theme = readStoredTheme(entry);
		if (!theme) continue;
		const key = theme.name.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(theme);
	}
	return result;
}

export function buildCustomTheme(input: CustomThemeInput): ThemeDefinition {
	const error = nameError(input.name);
	if (error) throw new Error(error);
	const name = input.name.trim();
	const color = parseColor(input.background, 'Background color');
	const accent = parseColor(input.accent, 'Accent color');

	const rawImage = typeof input.image === 'string' ? input.image.trim() : '';
	const image = rawImage ? customBackgroundImage(rawImage) : undefined;
	if (rawImage && !image) {
		throw new Error(
			'Background image must be an HTTP(S) URL, a local path starting with /, or an image data URL.',
		);
	}

	const light = isLightThemeColor(color);
	const look = (): ThemeLook => ({
		background: { color, ...(image && { image }) },
		accent,
		ink: light ? lightInk : darkInk,
		muted: light ? lightMuted : darkMuted,
		textShadow: !light,
	});
	return { name, dark: look(), light: look() };
}

export type CustomThemeFields = Omit<CustomThemeInput, 'name'>;

export function buildEditedTheme(
	input: CustomThemeInput,
	editing?: { name: string | undefined; loaded: CustomThemeFields | undefined },
): ThemeDefinition {
	const built = buildCustomTheme(input);
	const saved = readCustomThemes();
	const find = (name: string | undefined) =>
		saved.find((theme) => theme.name.toLowerCase() === name?.toLowerCase());
	const edited = find(editing?.name);
	const existing = edited ?? find(built.name);
	if (!existing) return built;

	const loaded = edited ? editing?.loaded : undefined;
	const changed = (key: keyof CustomThemeFields) =>
		!loaded || (input[key] ?? '').trim() !== (loaded[key] ?? '').trim();

	const merge = (look: ThemeLook): ThemeLook => {
		const next = built.dark;
		const color = changed('background') ? next.background.color : look.background.color;
		const image = changed('image') ? next.background.image : look.background.image;
		return {
			...(color === look.background.color ? look : next),
			background: { color, ...(image && { image }) },
			accent: changed('accent') ? next.accent : look.accent,
		};
	};
	return {
		name: built.name,
		...(existing.editableColor !== undefined && { editableColor: existing.editableColor }),
		dark: merge(existing.dark),
		light: merge(existing.light),
	};
}

function normalizeLook(look: ThemeLook): ThemeLook {
	const color = parseColor(look.background.color, 'Background color');
	const accent = parseColor(look.accent, 'Accent color');
	const ink = parseColor(look.ink, 'Ink color');
	const muted = parseColor(look.muted, 'Muted color');

	const rawImage = typeof look.background.image === 'string' ? look.background.image.trim() : '';
	const image = rawImage ? customBackgroundImage(rawImage) : undefined;
	if (rawImage && !image) {
		throw new Error(
			'Background image must be an HTTP(S) URL, a local path starting with /, or an image data URL.',
		);
	}
	const chromeColor =
		look.chromeColor === undefined ? undefined : parseColor(look.chromeColor, 'Theme color');
	const chrome = look.chrome ? readChrome(look.chrome) : undefined;
	if (look.chrome && !chrome) throw new Error('Chrome palette is incomplete.');

	return {
		background: { color, ...(image && { image }) },
		accent,
		ink,
		muted,
		textShadow: look.textShadow ?? !isLightThemeColor(color),
		...(chromeColor && { chromeColor }),
		...(chrome && { chrome }),
	};
}

function storeCustomThemes(customThemes: readonly ThemeDefinition[]): void {
	storage[customThemesKey] = JSON.stringify(customThemes.map(toThemeData));
}

export function saveCustomTheme(theme: ThemeDefinition): void {
	const error = nameError(theme.name);
	if (error) throw new Error(error);
	const name = theme.name.trim();
	const normalized: ThemeDefinition = {
		name,
		...(theme.editableColor !== undefined && { editableColor: theme.editableColor }),
		dark: normalizeLook(theme.dark),
		light: normalizeLook(theme.light),
	};

	const saved = readCustomThemes();
	const index = saved.findIndex((item) => item.name.toLowerCase() === name.toLowerCase());
	if (index === -1) saved.push(normalized);
	else saved[index] = normalized;
	storeCustomThemes(saved);
}

export function deleteCustomTheme(name: string): void {
	storeCustomThemes(readCustomThemes().filter((theme) => theme.name !== name));
}

export function isCustomTheme(name: string | undefined): boolean {
	if (typeof name !== 'string' || isTheme(name)) return false;
	return readCustomThemes().some((theme) => theme.name === name);
}

export function availableThemeNames(): string[] {
	return [...themeNames, ...readCustomThemes().map((theme) => theme.name)];
}

export function resolveThemeName(value: string | undefined): string {
	if (isTheme(value)) return value;
	if (typeof value === 'string' && Object.hasOwn(themeAliases, value)) {
		return themeAliases[value as keyof typeof themeAliases];
	}
	if (typeof value === 'string') {
		const custom = readCustomThemes().find((theme) => theme.name === value);
		if (custom) return custom.name;
	}
	return defaultTheme;
}

export function resolveThemeDefinition(value: string | undefined): ThemeDefinition {
	if (isTheme(value)) return themes[value];
	if (typeof value === 'string' && Object.hasOwn(themeAliases, value)) {
		return themes[themeAliases[value as keyof typeof themeAliases]];
	}
	if (typeof value === 'string') {
		const custom = readCustomThemes().find((theme) => theme.name === value);
		if (custom) return custom;
	}
	return themes[defaultTheme];
}

type ThemeImportEntries = { themes: ThemeDefinition[]; skipped: number };

function parseThemeImportEntries(text: string): ThemeImportEntries {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error('Theme file is not valid JSON.');
	}

	let candidates: unknown[];
	if (Array.isArray(parsed)) {
		candidates = parsed;
	} else if (parsed && typeof parsed === 'object') {
		const record = parsed as Record<string, unknown>;
		if (Object.hasOwn(record, 'themes')) {
			if (!Array.isArray(record.themes)) {
				throw new Error('Theme file is not a recognized theme export.');
			}
			const version = record.version;
			if (
				version !== undefined &&
				(typeof version !== 'number' ||
					!Number.isInteger(version) ||
					version < 1 ||
					version > themeSchemaVersion)
			) {
				throw new Error('Unsupported theme file version.');
			}
			candidates = record.themes;
		} else if (typeof record.name === 'string') {
			candidates = [parsed];
		} else {
			throw new Error('Theme file is not a recognized theme export.');
		}
	} else {
		throw new Error('Theme file is not a recognized theme export.');
	}

	const themes: ThemeDefinition[] = [];
	const seen = new Set<string>();
	let skipped = 0;
	for (const candidate of candidates) {
		const theme = readStoredTheme(candidate);
		if (!theme || seen.has(theme.name.toLowerCase())) {
			skipped++;
			continue;
		}
		seen.add(theme.name.toLowerCase());
		themes.push(theme);
	}
	return { themes, skipped };
}

export function parseThemeImport(text: string): ThemeDefinition[] {
	return parseThemeImportEntries(text).themes;
}

export function importCustomThemes(text: string): { imported: string[]; skipped: number } {
	const { themes: entries, skipped: initialSkipped } = parseThemeImportEntries(text);
	const imported: string[] = [];
	let skipped = initialSkipped;
	for (const theme of entries) {
		try {
			saveCustomTheme(theme);
			imported.push(theme.name);
		} catch {
			skipped++;
		}
	}
	return { imported, skipped };
}
