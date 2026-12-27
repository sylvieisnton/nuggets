import { createEffect } from 'solid-js';
import { applyBackground } from '../theme-background';
import { isLightThemeColor } from '../theme-presets';
import { activeAccent } from '../themes';
import { styleForTheme, wallpaperStyle } from '../wallpaper';
import { draftTheme, type Draft } from './draft';
import type { CustomizeRefs, CustomizeViewState } from './state';

export function syncPreview(
	refs: CustomizeRefs,
	view: () => CustomizeViewState,
	draft: () => Draft,
) {
	createEffect(
		() => {
			const current = view();
			const value = draft();
			const drafted = value.active ? draftTheme(value) : undefined;
			const style = drafted
				? styleForTheme(drafted, undefined, 'Default')
				: wallpaperStyle(current.activeName);
			return {
				style,
				light: drafted ? isLightThemeColor(style.theme.background.color) : style.light,
				accent: drafted ? style.theme.accent : activeAccent(),
			};
		},
		({ style, light, accent }) => {
			refs.preview.dataset.theme = style.name;
			refs.preview.dataset.shadow = style.textShadow ? 'on' : 'off';
			refs.preview.dataset.tone = light ? 'light' : 'dark';
			applyBackground(refs.preview, style, '--preview-background');
			refs.preview.style.setProperty('--preview-ink', style.ink);
			refs.preview.style.setProperty('--preview-muted', style.muted);
			refs.preview.style.setProperty('--preview-accent', accent);
			refs.clock.textContent = new Date().toLocaleTimeString('en-US', {
				hour: 'numeric',
				minute: '2-digit',
			});
		},
	);
}
