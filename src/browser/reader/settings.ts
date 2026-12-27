import { storage } from '../../shared/storage';
import type { ReaderSettings, ReaderTheme, ReaderWidth } from './types';

export const readerSettingsKey = 'readerSettings';
export const readerDefaultSettings: ReaderSettings = {
	fontSize: 18,
	width: 'medium',
	theme: 'light',
};
export const minReaderFontSize = 14;
export const maxReaderFontSize = 28;
const readerFontStep = 2;
export const readerWidths: Record<ReaderWidth, string> = {
	narrow: '600px',
	medium: '720px',
	wide: '900px',
};

const readerThemes: readonly ReaderTheme[] = ['light', 'sepia', 'dark'];
const readerWidthNames: readonly ReaderWidth[] = ['narrow', 'medium', 'wide'];

export function clampReaderFontSize(size: number): number {
	if (!Number.isFinite(size)) return readerDefaultSettings.fontSize;
	return Math.min(maxReaderFontSize, Math.max(minReaderFontSize, Math.round(size)));
}

export function stepReaderFontSize(size: number, direction: 1 | -1): number {
	return clampReaderFontSize(clampReaderFontSize(size) + direction * readerFontStep);
}

export function normalizeReaderSettings(value: unknown): ReaderSettings {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		return { ...readerDefaultSettings };
	}
	const raw = value as Record<string, unknown>;
	const fontSize =
		typeof raw.fontSize === 'number' && Number.isFinite(raw.fontSize)
			? clampReaderFontSize(raw.fontSize)
			: readerDefaultSettings.fontSize;
	const width = readerWidthNames.includes(raw.width as ReaderWidth)
		? (raw.width as ReaderWidth)
		: readerDefaultSettings.width;
	const theme = readerThemes.includes(raw.theme as ReaderTheme)
		? (raw.theme as ReaderTheme)
		: readerDefaultSettings.theme;
	return { fontSize, width, theme };
}

export function readReaderSettings(): ReaderSettings {
	try {
		const raw = storage[readerSettingsKey];
		if (!raw) return { ...readerDefaultSettings };
		return normalizeReaderSettings(JSON.parse(raw));
	} catch {
		return { ...readerDefaultSettings };
	}
}

export function writeReaderSettings(settings: ReaderSettings): boolean {
	try {
		storage[readerSettingsKey] = JSON.stringify(normalizeReaderSettings(settings));
		return true;
	} catch {
		return false;
	}
}
