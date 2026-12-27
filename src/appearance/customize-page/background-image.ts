import { storage } from '../../shared/storage';
import { themes } from '../theme-presets/bundled';

export const maxBackgroundImageBytes = 4 * 1024 * 1024;
export const backgroundImageSaveError = 'Could not save the background image: storage is full.';

export const bundledWallpapers = (['Nuggets', 'MeeMaw'] as const).flatMap((name) => {
	const { image } = themes[name].dark.background;
	return image ? [{ name, image }] : [];
});

export function saveBackgroundImage(
	image: string,
	store: Record<string, string> = storage,
): boolean {
	const previousImage = store.themeImage;
	const previousBackground = store.themeBackground;
	try {
		store.themeImage = image;
		store.themeBackground = 'Custom';
		return true;
	} catch {
		try {
			if (previousImage === undefined) delete store.themeImage;
			else store.themeImage = previousImage;
			if (previousBackground === undefined) delete store.themeBackground;
			else store.themeBackground = previousBackground;
		} catch {}
		return false;
	}
}
