import { For, createSignal, flush } from 'solid-js';
import { render } from '@solidjs/web';
import './undo-toast.scss';

export const undoToastDuration = 8000;

export const maxUndoToasts = 3;

export type UndoToastEntry = {
	id: number;
	message: string;
	undo: () => void;
};

export type UndoToastHost = {
	mount(entry: UndoToastEntry): void;
	unmount(entry: UndoToastEntry): void;
};

type UndoTimerHandle = unknown;

export type UndoTimer = {
	set(callback: () => void, ms: number): UndoTimerHandle;
	clear(handle: UndoTimerHandle): void;
	now(): number;
};

const defaultTimer: UndoTimer = {
	set: (callback, ms) => setTimeout(callback, ms),
	clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
	now: () => Date.now(),
};

type ToastState = {
	entry: UndoToastEntry;
	handle?: UndoTimerHandle;
	startedAt: number;
	remaining: number;
	paused: boolean;
};

type UndoToastControllerOptions = {
	timer?: UndoTimer;
	maxVisible?: number;
	duration?: number;
};

export class UndoToastController {
	private readonly host: UndoToastHost;
	private readonly timer: UndoTimer;
	private readonly maxVisible: number;
	private readonly duration: number;
	private nextId = 1;
	private readonly items: ToastState[] = [];

	constructor(host: UndoToastHost, options: UndoToastControllerOptions = {}) {
		this.host = host;
		this.timer = options.timer ?? defaultTimer;
		this.maxVisible = Math.max(1, options.maxVisible ?? maxUndoToasts);
		this.duration = options.duration ?? undoToastDuration;
	}

	get visible(): readonly UndoToastEntry[] {
		return this.items.map((item) => item.entry);
	}

	show(message: string, undo: () => void, options: { duration?: number } = {}): number {
		const entry: UndoToastEntry = { id: this.nextId++, message, undo };
		const state: ToastState = {
			entry,
			startedAt: 0,
			remaining: Math.max(0, options.duration ?? this.duration),
			paused: false,
		};
		this.items.push(state);
		this.host.mount(entry);
		while (this.items.length > this.maxVisible) this.remove(this.items[0]);
		this.schedule(state);
		return entry.id;
	}

	undo(id: number): boolean {
		const state = this.find(id);
		if (!state) return false;
		this.remove(state);
		state.entry.undo();
		return true;
	}

	dismiss(id: number): boolean {
		const state = this.find(id);
		if (!state) return false;
		this.remove(state);
		return true;
	}

	pause(id: number): void {
		const state = this.find(id);
		if (!state || state.paused) return;
		state.paused = true;
		if (state.handle !== undefined) this.timer.clear(state.handle);
		state.handle = undefined;
		state.remaining = Math.max(0, state.remaining - (this.timer.now() - state.startedAt));
	}

	resume(id: number): void {
		const state = this.find(id);
		if (!state || !state.paused) return;
		state.paused = false;
		this.schedule(state);
	}

	clear(): void {
		for (const state of [...this.items]) this.remove(state);
	}

	private find(id: number): ToastState | undefined {
		return this.items.find((item) => item.entry.id === id);
	}

	private schedule(state: ToastState): void {
		state.startedAt = this.timer.now();
		state.handle = this.timer.set(() => this.remove(state), state.remaining);
	}

	private remove(state: ToastState): void {
		if (state.handle !== undefined) this.timer.clear(state.handle);
		state.handle = undefined;
		const index = this.items.indexOf(state);
		if (index !== -1) this.items.splice(index, 1);
		this.host.unmount(state.entry);
	}
}

type UndoToastHostParts = {
	host: UndoToastHost;
	controller: () => UndoToastController;
};

type UndoToastItemProps = {
	entry: UndoToastEntry;
	onUndo: (id: number) => void;
	onPause: (id: number) => void;
	onResume: (id: number) => void;
	onDismiss: (id: number) => void;
};

function UndoToastItem(props: UndoToastItemProps) {
	let toast!: HTMLDivElement;
	return (
		<div
			ref={(element) => {
				toast = element;
			}}
			class="undo-toast"
			data-toast-id={String(props.entry.id)}
			role="status"
			aria-live="polite"
			aria-atomic="true"
			onPointerEnter={() => props.onPause(props.entry.id)}
			onPointerLeave={() => props.onResume(props.entry.id)}
			onFocusIn={() => props.onPause(props.entry.id)}
			onFocusOut={(event) => {
				const next = event.relatedTarget;
				if (!(next instanceof Node) || !toast.contains(next))
					props.onResume(props.entry.id);
			}}
			onKeyDown={(event) => {
				if (event.key !== 'Escape') return;
				event.preventDefault();
				props.onDismiss(props.entry.id);
			}}
		>
			<span class="undo-toast-message">{props.entry.message}</span>
			<button
				type="button"
				class="undo-toast-action"
				aria-label={`Undo: ${props.entry.message}`}
				onClick={() => props.onUndo(props.entry.id)}
			>
				Undo
			</button>
		</div>
	);
}

function createDomHost(): UndoToastHostParts {
	let controller: UndoToastController | undefined;
	let dispose: (() => void) | undefined;
	let container: HTMLElement | undefined;
	const [entries, setEntries] = createSignal<UndoToastEntry[]>([]);
	let shown: UndoToastEntry[] = [];

	const host: UndoToastHost = {
		mount(entry) {
			if (!container) {
				container = document.createElement('div');
				container.id = 'undo-toasts';
				container.className = 'undo-toasts';
				container.setAttribute('role', 'region');
				container.setAttribute('aria-label', 'Undo notifications');
				document.body.append(container);
				dispose = render(
					() => (
						<For each={entries()}>
							{(item) => (
								<UndoToastItem
									entry={item}
									onUndo={(id) => controller?.undo(id)}
									onPause={(id) => controller?.pause(id)}
									onResume={(id) => controller?.resume(id)}
									onDismiss={(id) => controller?.dismiss(id)}
								/>
							)}
						</For>
					),
					container,
				);
			}
			shown = [...shown, entry];
			setEntries(shown);
			flush();
		},
		unmount(entry) {
			shown = shown.filter((item) => item.id !== entry.id);
			setEntries(shown);
			flush();
			if (!shown.length && container) {
				dispose?.();
				dispose = undefined;
				container.remove();
				container = undefined;
			}
		},
	};

	return {
		host,
		controller: () => {
			if (!controller) controller = new UndoToastController(host);
			return controller;
		},
	};
}

let domHost: UndoToastHostParts | undefined;

export function showUndoToast(
	message: string,
	undo: () => void,
	options: { duration?: number } = {},
): number {
	if (typeof document === 'undefined') return 0;
	if (!domHost) domHost = createDomHost();
	return domHost.controller().show(message, undo, options);
}

export function undoToastOffset(): number {
	if (typeof document === 'undefined') return 0;
	const container = document.getElementById('undo-toasts');
	if (!container) return 0;
	const height = container.getBoundingClientRect?.().height ?? 0;
	return height > 0 ? Math.ceil(height) + 12 : 0;
}
