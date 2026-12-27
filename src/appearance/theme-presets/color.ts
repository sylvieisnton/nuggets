import type { ThemeChrome, ThemeLook } from './types';

export const defaultSolidColor = '#171923';
export const defaultSolidLightColor = '#f4f6fb';

export function normalizeThemeColor(value: string): string {
	const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value);
	if (!match) return defaultSolidColor;
	const hex = match[1].toLowerCase();
	return `#${hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex}`;
}

export function isLightThemeColor(color: string): boolean {
	const [red, green, blue] = [1, 3, 5].map((start) => {
		const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
		return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.18;
}

function tint(base: string, color: string, amount: number): string {
	const channels = [1, 3, 5].map((start) => {
		const from = Number.parseInt(base.slice(start, start + 2), 16);
		const to = Number.parseInt(color.slice(start, start + 2), 16);
		return Math.round(from + (to - from) * amount)
			.toString(16)
			.padStart(2, '0');
	});
	return `#${channels.join('')}`;
}

export function deriveChrome(color: string): ThemeChrome {
	const hex = normalizeThemeColor(color);
	if (isLightThemeColor(hex)) {
		return {
			scheme: 'light',
			page: tint('#e5e7ef', hex, 0.2),
			edge: '#00000024',
			strip: tint('#e0e2eb', hex, 0.22),
			surface: tint('#f0f1f6', hex, 0.18),
			well: tint('#f9fafd', hex, 0.12),
			menu: tint('#fafbff', hex, 0.1),
			selected: tint('#d7dae5', hex, 0.22),
			hover: '#0000000d',
			line: '#00000014',
			text: '#171923',
			muted: '#5b5e6c',
			backdrop: '#00000066',
			panelShadow: '0 12px 32px #00000033',
			onAccent: '#17121a',
		};
	}

	return {
		scheme: 'dark',
		page: tint('#0d0e15', hex, 0.5),
		edge: '#ffffff20',
		strip: tint('#16161c', hex, 0.55),
		surface: tint('#222229', hex, 0.5),
		well: tint('#121218', hex, 0.45),
		menu: tint('#2d2d34', hex, 0.48),
		selected: tint('#3e3d46', hex, 0.45),
		hover: '#ffffff0e',
		line: '#ffffff16',
		text: '#e9e6ed',
		muted: '#b1acba',
		backdrop: '#070812a6',
		panelShadow: '0 12px 32px #05060c80',
		onAccent: '#17121a',
	};
}

export function accentTextColor(accent: string): string {
	return isLightThemeColor(normalizeThemeColor(accent)) ? '#17121a' : '#ffffff';
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
	const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
	const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
	const match = lightness - chroma / 2;
	let red = 0;
	let green = 0;
	let blue = 0;
	if (hue < 60) [red, green, blue] = [chroma, x, 0];
	else if (hue < 120) [red, green, blue] = [x, chroma, 0];
	else if (hue < 180) [red, green, blue] = [0, chroma, x];
	else if (hue < 240) [red, green, blue] = [0, x, chroma];
	else if (hue < 300) [red, green, blue] = [x, 0, chroma];
	else [red, green, blue] = [chroma, 0, x];
	const channel = (value: number) =>
		Math.round((value + match) * 255)
			.toString(16)
			.padStart(2, '0');
	return `#${channel(red)}${channel(green)}${channel(blue)}`;
}

export function deriveAccent(color: string): string {
	const hex = normalizeThemeColor(color);
	const [red, green, blue] = [1, 3, 5].map(
		(start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255,
	);
	const max = Math.max(red, green, blue);
	const min = Math.min(red, green, blue);
	const delta = max - min;
	if (delta < 0.08) return isLightThemeColor(hex) ? '#9a3412' : '#ff9362';
	let hue: number;
	if (max === red) hue = ((green - blue) / delta) % 6;
	else if (max === green) hue = (blue - red) / delta + 2;
	else hue = (red - green) / delta + 4;
	const accentHue = (((hue * 60 + 180) % 360) + 360) % 360;
	const accentLightness = isLightThemeColor(hex) ? 0.4 : 0.68;
	return hslToHex(accentHue, 0.78, accentLightness);
}

export function resolveChrome(
	theme: Pick<ThemeLook, 'accent' | 'chrome'>,
	color: string,
	accent = theme.accent,
): ThemeChrome {
	const chrome = theme.chrome ?? deriveChrome(color);
	const onAccent = accentTextColor(accent);
	return chrome.onAccent === onAccent ? chrome : { ...chrome, onAccent };
}
