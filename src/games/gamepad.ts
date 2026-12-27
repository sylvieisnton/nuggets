import {
	directionOrder,
	gamepadDeadzone,
	isConnected,
	readGamepadInput,
	type GamepadAction,
	type GamepadDirection,
	type GamepadInput,
	type GamepadSnapshot,
} from './gamepad-input';

export {
	gamepadDeadzone,
	gamepadButtonIndices,
	directionOrder,
	readGamepadInput,
	type GamepadDirection,
	type GamepadAction,
	type GamepadButtonState,
	type GamepadButtonInput,
	type GamepadSnapshot,
	type GamepadInput,
} from './gamepad-input';
export {
	findSpatialTarget,
	pickSpatialTarget,
	type FocusRect,
	type SpatialCandidate,
} from './gamepad-spatial';

type GamepadTimings = {
	deadzone: number;
	repeatDelayMs: number;
	repeatRateMs: number;
	closeChordMs: number;
};

type FrameRequest = (callback: FrameRequestCallback) => number;
type FrameCancel = (handle: number) => void;

export type GamepadListenerTarget = {
	addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
	removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
};

type GamepadControllerOptions = {
	onAction?: (action: GamepadAction) => void;
	onClosePlayer?: () => void;
	getGamepads?: () => ArrayLike<GamepadSnapshot | null | undefined>;
	now?: () => number;
	isVisible?: () => boolean;
	isDocumentVisible?: () => boolean;
	isPlayerOpen?: () => boolean;
	requestFrame?: FrameRequest;
	cancelFrame?: FrameCancel;
	timings?: Partial<GamepadTimings>;
	targetWindow?: GamepadListenerTarget;
	targetDocument?: GamepadListenerTarget;
};

type GamepadController = {
	readonly running: boolean;
	start(): void;
	stop(): void;
	refresh(): void;
	dispose(): void;
};

const gamepadRepeatDelayMs = 400;
const gamepadRepeatRateMs = 120;
const gamepadCloseChordMs = 1000;
export const gamepadFocusClass = 'is-gamepad-focus';

const defaultGamepadTimings: GamepadTimings = {
	deadzone: gamepadDeadzone,
	repeatDelayMs: gamepadRepeatDelayMs,
	repeatRateMs: gamepadRepeatRateMs,
	closeChordMs: gamepadCloseChordMs,
};

function defaultGetGamepads(): ArrayLike<GamepadSnapshot | null | undefined> {
	if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
	return (navigator.getGamepads() ?? []) as ArrayLike<GamepadSnapshot | null | undefined>;
}

function defaultNow(): number {
	if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
		return performance.now();
	}
	return Date.now();
}

function defaultIsDocumentVisible(): boolean {
	return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

function defaultRequestFrame(callback: FrameRequestCallback): number {
	if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
	return 0;
}

function defaultCancelFrame(handle: number): void {
	if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
}

function firstConnectedGamepad(
	getGamepads: () => ArrayLike<GamepadSnapshot | null | undefined>,
): GamepadSnapshot | undefined {
	let pads: ArrayLike<GamepadSnapshot | null | undefined>;
	try {
		pads = getGamepads();
	} catch {
		return undefined;
	}
	if (!pads) return undefined;
	for (let index = 0; index < pads.length; index++) {
		const pad = pads[index];
		if (isConnected(pad)) return pad;
	}
	return undefined;
}

type ButtonAction = Exclude<GamepadAction, GamepadDirection>;

const buttonActions: readonly ButtonAction[] = [
	'activate',
	'back',
	'favorite',
	'search',
	'previous-category',
	'next-category',
];

export function createGamepadController(options: GamepadControllerOptions = {}): GamepadController {
	const timings: GamepadTimings = { ...defaultGamepadTimings, ...options.timings };
	const getGamepads = options.getGamepads ?? defaultGetGamepads;
	const now = options.now ?? defaultNow;
	const isVisible = options.isVisible ?? (() => true);
	const isDocumentVisible = options.isDocumentVisible ?? defaultIsDocumentVisible;
	const isPlayerOpen = options.isPlayerOpen ?? (() => false);
	const requestFrame = options.requestFrame ?? defaultRequestFrame;
	const cancelFrame = options.cancelFrame ?? defaultCancelFrame;
	const onAction = options.onAction;
	const onClosePlayer = options.onClosePlayer;
	const targetWindow =
		options.targetWindow ?? (typeof window === 'undefined' ? undefined : window);
	const targetDocument =
		options.targetDocument ?? (typeof document === 'undefined' ? undefined : document);

	const directionState: Record<GamepadDirection, { held: boolean; nextAt: number }> = {
		up: { held: false, nextAt: 0 },
		down: { held: false, nextAt: 0 },
		left: { held: false, nextAt: 0 },
		right: { held: false, nextAt: 0 },
	};
	const buttonState: Record<ButtonAction, boolean> = {
		activate: false,
		back: false,
		favorite: false,
		search: false,
		'previous-category': false,
		'next-category': false,
	};

	let active = false;
	let disposed = false;
	let frameHandle: number | undefined;
	let listening = false;
	let chordStartedAt: number | undefined;
	let chordTriggered = false;

	function emit(action: GamepadAction): void {
		onAction?.(action);
	}

	function resetInputState(): void {
		for (const direction of directionOrder) {
			directionState[direction].held = false;
			directionState[direction].nextAt = 0;
		}
		for (const action of buttonActions) buttonState[action] = false;
		chordStartedAt = undefined;
		chordTriggered = false;
	}

	function syncSuppressedState(input: GamepadInput): void {
		for (const direction of directionOrder) {
			directionState[direction].held = input.directions[direction];
			directionState[direction].nextAt = input.directions[direction]
				? Number.POSITIVE_INFINITY
				: 0;
		}
		buttonState.activate = input.activate;
		buttonState.back = input.back;
		buttonState.favorite = input.favorite;
		buttonState.search = input.search;
		buttonState['previous-category'] = input.previousCategory;
		buttonState['next-category'] = input.nextCategory;
	}

	function processPlayerOpen(input: GamepadInput, timestamp: number): void {
		syncSuppressedState(input);
		if (!input.closeChord) {
			chordStartedAt = undefined;
			chordTriggered = false;
			return;
		}
		if (chordStartedAt === undefined) {
			chordStartedAt = timestamp;
			chordTriggered = false;
		}
		if (!chordTriggered && timestamp - chordStartedAt >= timings.closeChordMs) {
			chordTriggered = true;
			onClosePlayer?.();
		}
	}

	function processInput(input: GamepadInput, timestamp: number): void {
		for (const direction of directionOrder) {
			const state = directionState[direction];
			if (!input.directions[direction]) {
				state.held = false;
				state.nextAt = 0;
				continue;
			}
			if (!state.held) {
				state.held = true;
				state.nextAt = timestamp + timings.repeatDelayMs;
				emit(direction);
				continue;
			}
			if (timestamp >= state.nextAt) {
				state.nextAt = timestamp + timings.repeatRateMs;
				emit(direction);
			}
		}
		const pressed: Record<ButtonAction, boolean> = {
			activate: input.activate,
			back: input.back,
			favorite: input.favorite,
			search: input.search,
			'previous-category': input.previousCategory,
			'next-category': input.nextCategory,
		};
		for (const action of buttonActions) {
			const down = pressed[action];
			const wasDown = buttonState[action];
			buttonState[action] = down;
			if (down && !wasDown) emit(action);
		}
	}

	function canPoll(): boolean {
		if (!active || disposed) return false;
		if (!isVisible()) return false;
		if (!isDocumentVisible()) return false;
		return firstConnectedGamepad(getGamepads) !== undefined;
	}

	function schedule(): void {
		if (!active || disposed || frameHandle !== undefined) return;
		if (!canPoll()) return;
		frameHandle = requestFrame(frame);
	}

	function frame(): void {
		frameHandle = undefined;
		if (!active || disposed) return;
		if (!isVisible() || !isDocumentVisible()) return;
		const pad = firstConnectedGamepad(getGamepads);
		if (!pad) return;
		const input = readGamepadInput(pad, timings.deadzone);
		const timestamp = now();
		if (isPlayerOpen()) processPlayerOpen(input, timestamp);
		else {
			chordStartedAt = undefined;
			chordTriggered = false;
			processInput(input, timestamp);
		}
		if (!active || disposed) return;
		if (!isVisible() || !isDocumentVisible()) return;
		frameHandle = requestFrame(frame);
	}

	function cancelScheduled(): void {
		if (frameHandle === undefined) return;
		const handle = frameHandle;
		frameHandle = undefined;
		cancelFrame(handle);
	}

	function onDeviceChange(): void {
		refresh();
	}

	function onVisibilityChange(): void {
		refresh();
	}

	function attachListeners(): void {
		if (listening) return;
		listening = true;
		targetWindow?.addEventListener('gamepadconnected', onDeviceChange);
		targetWindow?.addEventListener('gamepaddisconnected', onDeviceChange);
		targetDocument?.addEventListener('visibilitychange', onVisibilityChange);
	}

	function detachListeners(): void {
		if (!listening) return;
		listening = false;
		targetWindow?.removeEventListener('gamepadconnected', onDeviceChange);
		targetWindow?.removeEventListener('gamepaddisconnected', onDeviceChange);
		targetDocument?.removeEventListener('visibilitychange', onVisibilityChange);
	}

	function refresh(): void {
		if (!active || disposed) return;
		if (!canPoll()) {
			cancelScheduled();
			return;
		}
		if (frameHandle === undefined) schedule();
	}

	function start(): void {
		if (disposed || active) return;
		active = true;
		attachListeners();
		refresh();
	}

	function stop(): void {
		active = false;
		cancelScheduled();
		detachListeners();
		resetInputState();
	}

	function dispose(): void {
		if (disposed) return;
		stop();
		disposed = true;
	}

	return {
		get running() {
			return active && !disposed;
		},
		start,
		stop,
		refresh,
		dispose,
	};
}
