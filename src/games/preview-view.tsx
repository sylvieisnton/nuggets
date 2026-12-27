import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';

export type PreviewState =
	{ kind: 'initials'; text: string } | { kind: 'image'; src: string; part: string };

type GamePreviewProps = {
	state: () => PreviewState;
};

export function GamePreviewView(props: GamePreviewProps): JSX.Element {
	const image = () => {
		const state = props.state();
		return state.kind === 'image' ? state : undefined;
	};
	const initials = () => {
		const state = props.state();
		return state.kind === 'initials' ? state.text : '';
	};
	return (
		<Show
			when={image()}
			fallback={<span class="nuggets-page-games-preview-initials">{initials()}</span>}
		>
			{(image) => <img class={`nuggets-page-${image().part}`} alt="" src={image().src} />}
		</Show>
	);
}
