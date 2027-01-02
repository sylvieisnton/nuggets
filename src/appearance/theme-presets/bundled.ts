import { defaultBackground, meemawBackground } from '../../shared/paths';
import { accentTextColor, deriveChrome } from './color';
import { resolveLooks } from './looks';
import type { ThemeChrome, ThemeDefinition, ThemeLook, ThemeLookData } from './types';

type BundledTheme = Pick<ThemeDefinition, 'name' | 'editableColor'> &
	({ dark: ThemeLook; light: ThemeLookData } | { dark: ThemeLookData; light: ThemeLook });

function defineTheme({ dark, light, ...theme }: BundledTheme): ThemeDefinition {
	const looks = resolveLooks(dark, light) as unknown as Pick<ThemeDefinition, 'dark' | 'light'>;
	return { ...theme, ...looks };
}

function lightChrome(color: string, accent: string): ThemeChrome {
	return { ...deriveChrome(color), scheme: 'light', onAccent: accentTextColor(accent) };
}

const includedThemes = {
	Nuggets: defineTheme({
		name: 'Nuggets',
		dark: {
			background: {
				image: defaultBackground,
				color: '#11131d',
				overlay: 'linear-gradient(180deg, #0c0d1500 52%, #0c0d154f)',
			},
			accent: '#ff9362',
			ink: '#f6f3fa',
			muted: '#c3c1ce',
			textShadow: true,
			chromeColor: '#11131a',
			chrome: {
				scheme: 'dark',
				page: '#10121b',
				edge: '#ffffff20',
				strip: '#17161b',
				surface: '#1d1c22',
				well: '#131217',
				menu: '#232228',
				selected: '#302d35',
				hover: '#ffffff0e',
				line: '#ffffff16',
				text: '#e9e6ed',
				muted: '#b1acba',
				backdrop: '#070812a6',
				panelShadow: '0 12px 32px #05060c80',
				onAccent: '#17121a',
			},
		},
		light: {
			background: { overlay: undefined },
			accent: '#a33a0a',
			muted: '#ffffff',
			chromeColor: '#e5e6eb',
			chrome: lightChrome('#f7f2ea', '#a33a0a'),
		},
	}),
	'Solid color': defineTheme({
		name: 'Solid color',
		editableColor: true,
		dark: {
			background: { color: '#171923' },
			accent: '#ff9362',
			ink: '#ffffff',
			muted: '#ffffff',
			textShadow: false,
			flatText: undefined,
		},
		light: {
			background: { color: '#f4f6fb' },
			accent: '#9a3412',
			ink: '#171923',
			muted: '#4f4b58',
			flatText: true,
		},
	}),
	MeeMaw: defineTheme({
		name: 'MeeMaw',
		dark: {
			background: {
				image: meemawBackground,
				color: '#202c72',
				overlay: 'linear-gradient(180deg, #202c7200 52%, #0c0d154f)',
			},
			accent: '#ff7b7b',
			ink: '#f6f3fa',
			muted: '#c3c1ce',
			textShadow: true,
			chromeColor: undefined,
			chrome: undefined,
		},
		light: {
			background: { overlay: undefined },
			accent: '#ad2f2f',
			muted: '#ffffff',
			chromeColor: '#e5e6ef',
			chrome: lightChrome('#f6f2fb', '#ad2f2f'),
		},
	}),
	Miku: defineTheme({
		name: 'Miku',
		dark: {
			background: {
				image: 'https://wallpapercave.com/wp/wp6650534.jpg',
				color: '#2a024b',
			},
			accent: '#66d1ff',
			ink: '#f6f3fa',
			muted: '#c3c1ce',
			textShadow: true,
			chromeColor: undefined,
			chrome: undefined,
		},
		light: {
			accent: '#0a5a80',
			muted: '#ffffff',
			chromeColor: '#e4e6ef',
			chrome: lightChrome('#f4f2fc', '#0a5a80'),
		},
	}),
} satisfies Record<string, ThemeDefinition>;

export const themes: Readonly<Record<keyof typeof includedThemes, ThemeDefinition>> =
	includedThemes;

export const defaultTheme = 'Nuggets';

export type ThemeName = keyof typeof themes;

export const themeAliases = { Solid: 'Solid color' } as const satisfies Record<string, ThemeName>;

export const themeNames: readonly ThemeName[] = Object.keys(themes) as ThemeName[];

export function isTheme(value: string | undefined): value is ThemeName {
	return typeof value === 'string' && Object.hasOwn(themes, value);
}

export function resolveTheme(value: string | undefined): ThemeName {
	if (isTheme(value)) return value;
	if (typeof value === 'string' && Object.hasOwn(themeAliases, value)) {
		return themeAliases[value as keyof typeof themeAliases];
	}
	return defaultTheme;
}
