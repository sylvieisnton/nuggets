import { createSignal } from 'solid-js';
import { render, type JSX } from '@solidjs/web';

const refreshInterval = 10000;

function readClock(): { time: string; date: string } {
	const now = new Date();
	return {
		time: now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
		date: now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
	};
}

function Clock(props: { clock: { time: string; date: string } }): JSX.Element {
	return (
		<>
			{props.clock.time}
			<span>{props.clock.date}</span>
		</>
	);
}

export function mountClock(host: HTMLElement): () => void {
	const [clock, setClock] = createSignal(readClock());
	const timer = setInterval(() => setClock(readClock()), refreshInterval);
	const dispose = render(() => <Clock clock={clock()} />, host);
	return () => {
		clearInterval(timer);
		dispose();
	};
}
