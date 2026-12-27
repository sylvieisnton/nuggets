import { render } from '@solidjs/web';
import { subscribeThemeScheme } from '../theme-mode';
import type { Actions } from './state';
import {
	mounted,
	observeThemeControls,
	pruneThemeControls,
	syncThemeControls,
	type ThemeControlSync,
} from './theme-controls';
import { CustomizeView } from './view';

export type CustomizeOptions = { compact?: boolean };

export type CustomizeSync = (() => void) & { dispose: () => void };

export function renderCustomize(
	results: HTMLElement,
	actions: Actions,
	options: CustomizeOptions = {},
): CustomizeSync {
	const previous = mounted.get(results);
	if (previous && !previous.isConnected()) {
		syncThemeControls.delete(previous);
		previous.release();
	}
	pruneThemeControls();

	let preview!: () => HTMLElement;
	let syncView!: () => void;
	const dispose = render(
		() => (
			<CustomizeView
				actions={actions}
				compact={options.compact}
				register={(element, sync) => {
					preview = element;
					syncView = sync;
				}}
			/>
		),
		results,
	);

	let released = false;
	let unsubscribeScheme: (() => void) | undefined;
	const entry: ThemeControlSync = {
		isConnected: () => preview().isConnected,
		sync: () => {
			if (!preview().isConnected) {
				syncThemeControls.delete(entry);
				entry.release();
				pruneThemeControls();
				return;
			}
			syncView();
		},
		release: () => {
			if (released) return;
			released = true;
			unsubscribeScheme?.();
			if (results.contains(preview()) || !results.hasChildNodes()) dispose();
		},
	};
	mounted.set(results, entry);
	syncThemeControls.add(entry);
	observeThemeControls();

	unsubscribeScheme = subscribeThemeScheme(() => {
		if (preview().isConnected) syncView();
	});

	return Object.assign(entry.sync, { dispose: () => entry.release() });
}
