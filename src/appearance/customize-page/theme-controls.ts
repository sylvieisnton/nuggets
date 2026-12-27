export type ThemeControlSync = {
	isConnected: () => boolean;
	sync: () => void;
	release: () => void;
};

export const syncThemeControls = new Set<ThemeControlSync>();
let themeControlObserver: MutationObserver | undefined;
export const mounted = new WeakMap<HTMLElement, ThemeControlSync>();

export function pruneThemeControls() {
	for (const entry of syncThemeControls) {
		if (entry.isConnected()) continue;
		syncThemeControls.delete(entry);
		entry.release();
	}
	if (!syncThemeControls.size && themeControlObserver) {
		themeControlObserver.disconnect();
		themeControlObserver = undefined;
	}
}

export function observeThemeControls() {
	if (
		themeControlObserver ||
		typeof MutationObserver === 'undefined' ||
		typeof document === 'undefined' ||
		!document.documentElement
	)
		return;
	themeControlObserver = new MutationObserver(() => pruneThemeControls());
	themeControlObserver.observe(document.documentElement, {
		childList: true,
		subtree: true,
	});
}

if (typeof window !== 'undefined') {
	window.addEventListener('storage', () => {
		pruneThemeControls();
		for (const entry of [...syncThemeControls]) entry.sync();
	});
}
