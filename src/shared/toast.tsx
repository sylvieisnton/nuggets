import { createEffect, createSignal } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import { undoToastOffset } from './undo-toast';

const [message, setMessage] = createSignal('');
const [visible, setVisible] = createSignal(false);
const [bottom, setBottom] = createSignal('');
let timeout: ReturnType<typeof setTimeout> | undefined;

export function notice(text: string): void {
	setMessage(text);
	setVisible(true);
	const offset = undoToastOffset();
	setBottom(offset ? `calc(25px + ${offset}px)` : '');
	clearTimeout(timeout);
	timeout = setTimeout(() => setVisible(false), 3500);
}

function Toast(props: { host: HTMLElement }): JSX.Element {
	createEffect(
		() => ({ visible: visible(), bottom: bottom() }),
		(state) => {
			props.host.hidden = !state.visible;
			props.host.style.bottom = state.bottom;
		},
	);
	return <>{message()}</>;
}

export function mountToast(host: HTMLElement): () => void {
	return render(() => <Toast host={host} />, host);
}
