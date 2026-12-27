import { storage } from '../shared/storage';
import {
	defaultThemeMode,
	resolveThemeMode,
	resolveThemeScheme,
	systemThemeScheme,
	themeModeKey,
	themeModeLabels,
	themeModes,
	type ThemeMode,
	type ThemeScheme,
} from './theme-presets';

export { defaultThemeMode, themeModeKey, themeModeLabels, themeModes };
export type { ThemeMode, ThemeScheme };

export function readThemeMode(value = storage[themeModeKey]): ThemeMode {
	return resolveThemeMode(value);
}

export function saveThemeMode(mode: ThemeMode): void {
	storage[themeModeKey] = mode;
}

export function activeThemeScheme(
	mode = readThemeMode(),
	systemScheme = systemThemeScheme(),
): ThemeScheme {
	return resolveThemeScheme(mode, systemScheme);
}

type Listener = () => void;

const listeners = new Set<Listener>();
let bound = false;

function notify() {
	for (const listener of [...listeners]) listener();
}

function bindMedia() {
	if (bound || typeof matchMedia !== 'function') return;
	bound = true;
	matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', notify);
}

export function subscribeThemeScheme(listener: Listener): () => void {
	listeners.add(listener);
	bindMedia();
	return () => {
		listeners.delete(listener);
	};
}
