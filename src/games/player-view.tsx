import { Show } from 'solid-js';
import {
	registerDelegatedContainer,
	render,
	unregisterDelegatedContainer,
	type JSX,
} from '@solidjs/web';
import { Glyph } from '../pages/ui';

export type PlayerController = {
	setHost: (element: HTMLElement) => void;
	setStatus: (element: HTMLElement) => void;
	setCloseButton: (element: HTMLButtonElement) => void;
	hidden: () => boolean;
	titleText: () => string;
	titleLabel: () => string | undefined;
	windowed: () => boolean;
	volume: () => number;
	volumeReady: () => boolean;
	muted: () => boolean;
	fullscreen: () => boolean;
	statusText: () => string;
	statusHidden: () => boolean;
	openTab: () => void | Promise<void>;
	reload: () => void | Promise<void>;
	toggleWindowed: () => void | Promise<void>;
	toggleFullscreen: () => void | Promise<void>;
	toggleMute: () => void | Promise<void>;
	changeVolume: (value: number) => void;
	close: () => void | Promise<void>;
};

type GamesPlayerViewProps = {
	controller: PlayerController;
};

export function mountGamesPlayerView(controller: PlayerController): {
	element: HTMLElement;
	dispose: () => void;
} {
	const host = document.createElement('div');
	const dispose = render(() => <GamesPlayerView controller={controller} />, host);
	const element = host.firstElementChild as HTMLElement;
	registerDelegatedContainer(element);
	return {
		element,
		dispose: () => {
			unregisterDelegatedContainer(element);
			dispose();
		},
	};
}

function GamesPlayerView(props: GamesPlayerViewProps): JSX.Element {
	const c = props.controller;
	const controlLabel = (active: boolean, on: string, off: string) => (active ? on : off);
	return (
		<section
			class={['nuggets-page-games-player', { 'is-windowed': c.windowed() }]}
			aria-label="Game player"
			hidden={c.hidden()}
		>
			<div class="nuggets-page-games-player-stage">
				<div ref={c.setHost} class="nuggets-page-games-player-frame">
					<p
						ref={c.setStatus}
						class="nuggets-page-games-player-status"
						role="status"
						hidden={c.statusHidden()}
					>
						{c.statusText()}
					</p>
				</div>
				<div class="nuggets-page-games-player-controls">
					<h2
						class="nuggets-page-games-player-title"
						title={c.titleLabel()}
						aria-label={c.titleLabel()}
					>
						{c.titleText()}
					</h2>
					<button
						type="button"
						class="nuggets-page-games-player-control"
						aria-label="Open in new tab"
						title="Open in new tab"
						onClick={() => c.openTab()}
					>
						<Glyph name="external" />
					</button>
					<button
						type="button"
						class="nuggets-page-games-player-control"
						aria-label="Reload game"
						title="Reload game"
						onClick={() => c.reload()}
					>
						<Glyph name="reload" />
					</button>
					<button
						type="button"
						class="nuggets-page-games-player-control"
						aria-label={controlLabel(
							c.windowed(),
							'Exit windowed mode',
							'Enter windowed mode',
						)}
						title={controlLabel(
							c.windowed(),
							'Exit windowed mode',
							'Enter windowed mode',
						)}
						onClick={() => c.toggleWindowed()}
					>
						<Glyph name="window" />
					</button>
					<button
						type="button"
						class="nuggets-page-games-player-control"
						aria-label={controlLabel(
							c.fullscreen(),
							'Exit fullscreen',
							'Enter fullscreen',
						)}
						title={controlLabel(c.fullscreen(), 'Exit fullscreen', 'Enter fullscreen')}
						onClick={() => c.toggleFullscreen()}
					>
						<Show when={c.fullscreen()} fallback={<Glyph name="expand" />}>
							<Glyph name="minimize" />
						</Show>
					</button>
					<button
						type="button"
						class="nuggets-page-games-player-control"
						aria-label={controlLabel(c.muted(), 'Unmute game', 'Mute game')}
						title={controlLabel(c.muted(), 'Unmute game', 'Mute game')}
						onClick={() => c.toggleMute()}
					>
						<Show when={c.muted()} fallback={<Glyph name="volume" />}>
							<Glyph name="volume-x" />
						</Show>
					</button>
					<input
						class="nuggets-page-games-player-volume"
						type="range"
						min="0"
						max="100"
						step="1"
						aria-label="Game volume"
						title="Game volume"
						value={c.volumeReady() ? String(Math.round(c.volume() * 100)) : undefined}
						aria-valuetext={
							c.volumeReady() ? `${Math.round(c.volume() * 100)}%` : undefined
						}
						onInput={(event) => c.changeVolume(Number(event.currentTarget.value) / 100)}
					/>
					<button
						ref={c.setCloseButton}
						type="button"
						class="nuggets-page-games-player-control"
						aria-label="Close game"
						title="Close game"
						onClick={() => c.close()}
					>
						<Glyph name="x" />
					</button>
				</div>
			</div>
		</section>
	);
}
