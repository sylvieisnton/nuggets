import { sectionId } from '../../pages/ui';
import type { ThemeDefinition } from '../theme-presets';
import { exportCustomThemesJson } from '../themes';
import { downloadFile } from '../../shared/utils';

export function themeFilename(name: string) {
	const slug = sectionId(name);
	return `nuggets-${slug || 'custom'}-theme.json`;
}

export function downloadThemes(
	customThemes: readonly ThemeDefinition[],
	filename = 'nuggets-themes.json',
) {
	if (!customThemes.length) return;
	downloadFile(exportCustomThemesJson(customThemes), filename, 'application/json');
}
