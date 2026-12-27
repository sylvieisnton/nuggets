export type GamepadDirection = 'up' | 'down' | 'left' | 'right';

export type GamepadAction =
	| GamepadDirection
	| 'activate'
	| 'back'
	| 'favorite'
	| 'search'
	| 'previous-category'
	| 'next-category';

export type GamepadButtonState = {
	readonly pressed?: boolean;
	readonly value?: number;
};

export type GamepadButtonInput = GamepadButtonState | boolean | null | undefined;

export type GamepadSnapshot = {
	readonly connected?: boolean;
	readonly mapping?: string;
	readonly buttons?: ArrayLike<GamepadButtonInput>;
	readonly axes?: ArrayLike<number>;
};

export type GamepadInput = {
	readonly directions: Record<GamepadDirection, boolean>;
	readonly activate: boolean;
	readonly back: boolean;
	readonly favorite: boolean;
	readonly search: boolean;
	readonly previousCategory: boolean;
	readonly nextCategory: boolean;
	readonly closeChord: boolean;
};

export const gamepadDeadzone = 0.35;

export const gamepadButtonIndices = {
	activate: 0,
	back: 1,
	favorite: 2,
	search: 3,
	previousCategory: 4,
	nextCategory: 5,
	select: 8,
	start: 9,
	up: 12,
	down: 13,
	left: 14,
	right: 15,
} as const;

export const directionOrder: readonly GamepadDirection[] = ['up', 'down', 'left', 'right'];

function buttonPressed(buttons: ArrayLike<GamepadButtonInput> | undefined, index: number): boolean {
	if (!buttons || index < 0 || index >= buttons.length) return false;
	const button = buttons[index];
	if (typeof button === 'boolean') return button;
	if (!button) return false;
	if (typeof button.pressed === 'boolean') return button.pressed;
	return typeof button.value === 'number' && button.value > 0.5;
}

function axisValue(axes: ArrayLike<number> | undefined, index: number): number {
	if (!axes || index < 0 || index >= axes.length) return 0;
	const value = Number(axes[index]);
	return Number.isFinite(value) ? value : 0;
}

export function isConnected(
	gamepad: GamepadSnapshot | null | undefined,
): gamepad is GamepadSnapshot {
	return gamepad !== null && gamepad !== undefined && gamepad.connected !== false;
}

export function readGamepadInput(
	gamepad: GamepadSnapshot | null | undefined,
	deadzone: number = gamepadDeadzone,
): GamepadInput {
	const buttons = gamepad?.buttons;
	const axes = gamepad?.axes;
	const horizontal = axisValue(axes, 0);
	const vertical = axisValue(axes, 1);
	return {
		directions: {
			up: buttonPressed(buttons, gamepadButtonIndices.up) || vertical < -deadzone,
			down: buttonPressed(buttons, gamepadButtonIndices.down) || vertical > deadzone,
			left: buttonPressed(buttons, gamepadButtonIndices.left) || horizontal < -deadzone,
			right: buttonPressed(buttons, gamepadButtonIndices.right) || horizontal > deadzone,
		},
		activate: buttonPressed(buttons, gamepadButtonIndices.activate),
		back: buttonPressed(buttons, gamepadButtonIndices.back),
		favorite: buttonPressed(buttons, gamepadButtonIndices.favorite),
		search: buttonPressed(buttons, gamepadButtonIndices.search),
		previousCategory: buttonPressed(buttons, gamepadButtonIndices.previousCategory),
		nextCategory: buttonPressed(buttons, gamepadButtonIndices.nextCategory),
		closeChord:
			buttonPressed(buttons, gamepadButtonIndices.start) &&
			buttonPressed(buttons, gamepadButtonIndices.select),
	};
}
