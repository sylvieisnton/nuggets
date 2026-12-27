export const themeSchemes = ['light', 'dark'] as const;

export type ThemeScheme = (typeof themeSchemes)[number];

export function isThemeScheme(value: unknown): value is ThemeScheme {
	return typeof value === 'string' && (themeSchemes as readonly string[]).includes(value);
}

export interface ThemeBackground {
	image?: string;
	color: string;
	overlay?: string;
}

export interface ThemeChrome {
	scheme: ThemeScheme;
	page: string;
	edge: string;
	strip: string;
	surface: string;
	well: string;
	menu: string;
	selected: string;
	hover: string;
	line: string;
	text: string;
	muted: string;
	backdrop: string;
	panelShadow: string;
	onAccent: string;
}

export interface ThemeLook {
	background: ThemeBackground;
	accent: string;
	ink: string;
	muted: string;
	textShadow?: boolean;
	flatText?: boolean;
	chromeColor?: string;
	chrome?: ThemeChrome;
}

export interface ThemeDefinition {
	name: string;
	editableColor?: boolean;
	dark: ThemeLook;
	light: ThemeLook;
}

export type ResolvedTheme = ThemeLook & Pick<ThemeDefinition, 'name' | 'editableColor'>;

export type ThemeLookData = {
	[Key in Exclude<keyof ThemeLook, 'background'>]?: ThemeLook[Key] | null;
} & {
	background?: { color?: string; image?: string | null; overlay?: string | null };
};

export interface ThemeData {
	name: string;
	editableColor?: boolean;
	dark: ThemeLookData;
	light: ThemeLookData;
}

export const themeModes = ['system', 'light', 'dark'] as const;

export type ThemeMode = (typeof themeModes)[number];

export const defaultThemeMode: ThemeMode = 'system';

export const themeModeKey = 'themeMode';

export const themeModeLabels: Readonly<Record<ThemeMode, string>> = {
	system: 'System default',
	light: 'Light',
	dark: 'Dark',
};
