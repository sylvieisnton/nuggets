export const splitRatioKey = 'splitRatio';
export const splitLayoutKey = 'splitLayout';

export const defaultSplitRatio = 0.5;
export const minSplitRatio = 0.25;
export const maxSplitRatio = 0.75;
export const splitRatioStep = 0.05;
export const splitStackWidth = 700;
export const splitGap = 10;

export type SplitLayout = 'side-by-side' | 'stacked';

export function clampSplitRatio(value: number): number {
	if (!Number.isFinite(value)) return defaultSplitRatio;
	const clamped = Math.min(maxSplitRatio, Math.max(minSplitRatio, value));
	return Math.round(clamped * 1000) / 1000;
}

export function parseSplitRatio(value: string | undefined): number {
	const text = value?.trim() ?? '';
	if (!text) return defaultSplitRatio;
	const parsed = Number(text);
	return Number.isFinite(parsed) ? clampSplitRatio(parsed) : defaultSplitRatio;
}

export function formatSplitRatio(value: number): string {
	return String(clampSplitRatio(value));
}

export function splitRatioPercent(value: number): number {
	return Math.round(clampSplitRatio(value) * 100);
}

export function splitLayout(width: number, threshold = splitStackWidth): SplitLayout {
	return Number.isFinite(width) && width < threshold ? 'stacked' : 'side-by-side';
}

export function parseSplitLayout(value: string | undefined): SplitLayout | undefined {
	return value === 'side-by-side' || value === 'stacked' ? value : undefined;
}

export function toggledSplitPreference(shown: SplitLayout, width: number): SplitLayout | undefined {
	const next = shown === 'stacked' ? 'side-by-side' : 'stacked';
	return next === splitLayout(width) ? undefined : next;
}

export function splitRatioFromPointer(offset: number, extent: number, gap = splitGap): number {
	if (!Number.isFinite(offset) || !Number.isFinite(extent) || extent <= gap)
		return defaultSplitRatio;
	return clampSplitRatio((offset - gap / 2) / (extent - gap));
}

export function splitRatioForKey(
	current: number,
	key: string,
	layout: SplitLayout,
	shiftKey = false,
): number | undefined {
	const step = splitRatioStep * (shiftKey ? 2 : 1);
	if (key === 'Home') return minSplitRatio;
	if (key === 'End') return maxSplitRatio;
	if (layout === 'side-by-side') {
		if (key === 'ArrowLeft') return clampSplitRatio(current - step);
		if (key === 'ArrowRight') return clampSplitRatio(current + step);
		return undefined;
	}
	if (key === 'ArrowUp') return clampSplitRatio(current - step);
	if (key === 'ArrowDown') return clampSplitRatio(current + step);
	return undefined;
}
