import type { GamepadDirection } from './gamepad-input';

export type FocusRect = {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
};

export type SpatialCandidate<T> = {
	readonly element: T;
	readonly rect: FocusRect;
};

function rectCenter(rect: FocusRect): { x: number; y: number } {
	return { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 };
}

export function pickSpatialTarget<T>(
	currentRect: FocusRect,
	candidates: readonly SpatialCandidate<T>[],
	direction: GamepadDirection,
): T | undefined {
	const origin = rectCenter(currentRect);
	let best: T | undefined;
	let bestScore = Number.POSITIVE_INFINITY;
	for (const { element, rect } of candidates) {
		if (rect.right - rect.left <= 0 && rect.bottom - rect.top <= 0) continue;
		const target = rectCenter(rect);
		const dx = target.x - origin.x;
		const dy = target.y - origin.y;
		let primary: number;
		let secondary: number;
		switch (direction) {
			case 'right':
				if (dx <= 0.5) continue;
				primary = dx;
				secondary = Math.abs(dy);
				break;
			case 'left':
				if (dx >= -0.5) continue;
				primary = -dx;
				secondary = Math.abs(dy);
				break;
			case 'down':
				if (dy <= 0.5) continue;
				primary = dy;
				secondary = Math.abs(dx);
				break;
			case 'up':
				if (dy >= -0.5) continue;
				primary = -dy;
				secondary = Math.abs(dx);
				break;
		}
		const score = primary + secondary * 2;
		if (score < bestScore) {
			bestScore = score;
			best = element;
		}
	}
	return best;
}

export function findSpatialTarget<T extends Element>(
	current: Element,
	candidates: readonly T[],
	direction: GamepadDirection,
): T | undefined {
	const list = candidates
		.filter(
			(element) =>
				element !== current && !element.contains(current) && !current.contains(element),
		)
		.map((element) => ({ element, rect: element.getBoundingClientRect() }));
	return pickSpatialTarget(current.getBoundingClientRect(), list, direction);
}
