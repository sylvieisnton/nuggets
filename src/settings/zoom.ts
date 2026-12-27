export const minZoom = 0.5;
export const maxZoom = 2;
export const zoomStep = 0.1;
export const defaultZoom = 1;

export function clampZoom(level: number): number {
	if (!Number.isFinite(level)) return defaultZoom;
	const clamped = Math.min(maxZoom, Math.max(minZoom, level));
	return Math.round(clamped * 100) / 100;
}

export function nextZoom(level: number, direction: 1 | -1): number {
	const current = clampZoom(level);
	return clampZoom(Math.round((current + direction * zoomStep) * 100) / 100);
}

export function zoomIn(level: number): number {
	return nextZoom(level, 1);
}

export function zoomOut(level: number): number {
	return nextZoom(level, -1);
}

export function zoomLabel(level: number): string {
	return `${Math.round(clampZoom(level) * 100)}%`;
}
