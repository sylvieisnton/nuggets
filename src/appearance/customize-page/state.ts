import type { ThemeGalleryItem } from '../theme-gallery';
import type { ThemeDefinition, ThemeMode, ThemeScheme } from '../theme-presets';

export type Actions = { changed: () => void };

export type CustomizeViewState = {
	saved: ThemeDefinition[];
	activeName: string;
	items: ThemeGalleryItem[];
	scheme: ThemeScheme;
	mode: ThemeMode;
	showImageRow: boolean;
	showColorRow: boolean;
	tiles: boolean;
	clock: boolean;
	roundedCorners: boolean;
	motion: boolean;
	compactTabs: boolean;
	doubleClickCloseTab: boolean;
};

export type CustomizeRefs = {
	preview: HTMLDivElement;
	clock: HTMLSpanElement;
	nameInput: HTMLInputElement;
	backgroundInput: HTMLInputElement;
	imageInput: HTMLInputElement;
	accentInput: HTMLInputElement;
	imageFileInput: HTMLInputElement;
	bundledSelect: HTMLSelectElement;
	importInput: HTMLInputElement;
};
