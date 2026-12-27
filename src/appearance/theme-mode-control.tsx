import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { ThemeMode } from './theme-presets';
import { readThemeMode, saveThemeMode, themeModeLabels, themeModes } from './theme-mode';

const themeModeHint = 'Custom themes keep their own colors.';

type ThemeModeControlProps = {
	mode: ThemeMode;
	onChange: () => void;
};

export function ThemeModeControl(props: ThemeModeControlProps): JSX.Element {
	let group!: HTMLDivElement;

	function choose(mode: ThemeMode) {
		if (readThemeMode() !== mode) saveThemeMode(mode);
		props.onChange();
	}

	function onKeyDown(event: KeyboardEvent, mode: ThemeMode) {
		const current = themeModes.indexOf(mode);
		let next = -1;
		if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
			next = (current + 1) % themeModes.length;
		} else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
			next = (current - 1 + themeModes.length) % themeModes.length;
		} else if (event.key === 'Home') {
			next = 0;
		} else if (event.key === 'End') {
			next = themeModes.length - 1;
		}
		if (next === -1) return;
		event.preventDefault();
		choose(themeModes[next]);
		group.querySelectorAll('button')[next]?.focus();
	}

	return (
		<div class="nuggets-page-theme-mode">
			<div
				ref={(element) => {
					group = element;
				}}
				class="nuggets-page-theme-mode-options"
				role="radiogroup"
				aria-label="Mode"
			>
				<For each={themeModes}>
					{(mode) => (
						<button
							type="button"
							class={[
								'nuggets-page-theme-mode-option',
								{ active: props.mode === mode },
							]}
							role="radio"
							aria-checked={props.mode === mode ? 'true' : 'false'}
							data-theme-mode={mode}
							tabindex={props.mode === mode ? 0 : -1}
							onClick={() => choose(mode)}
							onKeyDown={(event) => onKeyDown(event, mode)}
						>
							{themeModeLabels[mode]}
						</button>
					)}
				</For>
			</div>
			<p class="nuggets-page-theme-mode-hint">{themeModeHint}</p>
		</div>
	);
}
