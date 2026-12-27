import { storage } from '../shared/storage';

export const roundedCornersKey = 'roundedCorners';

export function roundedCornersEnabled(value = storage[roundedCornersKey]): boolean {
	return value !== 'off';
}

export function applyRoundedCorners(target: HTMLElement = document.body): boolean {
	const enabled = roundedCornersEnabled();
	target.classList.toggle('no-corners', !enabled);
	return enabled;
}
