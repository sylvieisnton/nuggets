import { bundledAsset } from '../../shared/bundled-asset';
import type { ThemeLook } from './types';

export const backgroundModes = ['Default', 'Custom', 'Solid color'] as const;

export type BackgroundMode = (typeof backgroundModes)[number];

export function isBackgroundMode(value: string | undefined): value is BackgroundMode {
	return backgroundModes.some((mode) => mode === value);
}

export function resolveBackgroundMode(value: string | undefined): BackgroundMode {
	return isBackgroundMode(value) ? value : 'Default';
}

export const maxBackgroundDataUrlLength = 8000000;

const backgroundDataUrlPattern =
	/^data:image\/(?:png|jpeg|jpg|gif|webp|avif|bmp);base64,[a-z0-9+/]+={0,2}$/i;

export function isBase64ImageDataUrl(value: string | undefined): boolean {
	return typeof value === 'string' && /^data:image\/[a-z0-9.+-]+;base64,/i.test(value);
}

export function customBackgroundImage(value: string | undefined): string | undefined {
	const image = value?.trim();
	if (!image || /[\u0000-\u001f\u007f]/.test(image)) return;
	if (/^data:/i.test(image)) {
		if (image.length > maxBackgroundDataUrlLength) return;
		return backgroundDataUrlPattern.test(image) ? image : undefined;
	}
	if (image.startsWith('/') && !/^\/[/\\]/.test(image)) return image;
	if (!/^https?:\/\//i.test(image)) return;
	try {
		return new URL(image).hostname ? image : undefined;
	} catch {
		return undefined;
	}
}

export function themeBackground(
	theme: Pick<ThemeLook, 'background'>,
	color = theme.background.color,
): string {
	const { image, overlay } = theme.background;
	const escaped = (image && bundledAsset(image))?.replace(
		/["\\\n\r\f]/g,
		(character) => `\\${character.charCodeAt(0).toString(16)} `,
	);
	const base = escaped ? `center / cover no-repeat url("${escaped}") ${color}` : color;
	return overlay ? `${overlay}, ${base}` : base;
}
