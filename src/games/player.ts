import { createSignal, flush } from 'solid-js';
import { createProxyFrame } from '../proxy';
import { storage } from '../shared/storage';
import { activeTabIsPrivate } from '../tabs/private';
import { createGameAudio, type GameAudio } from './audio';
import { createPlaytimeTracker, type PlaytimeTracker } from './playtime';
import { isHttpUrl, notify } from '../shared/utils';
import { mountGamesPlayerView, type PlayerController } from './player-view';
import type { GameCard } from './ui';

const gameVolumeKey = 'gameVolume';
const playtimeFlushIntervalMs = 30000;

function readGameVolume(): number {
	const raw = storage[gameVolumeKey];
	if (raw === undefined) return 1;
	const value = Number(raw);
	return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

function writeGameVolume(value: number): void {
	try {
		storage[gameVolumeKey] = String(value);
	} catch {}
}

export function createGamesPlayer({
	onNewTab,
	setLibraryVisible,
	onPlaytimeChange,
	onFrame,
	isPrivate = activeTabIsPrivate,
	createFrame = createProxyFrame,
}: {
	onNewTab: (url: string) => void;
	setLibraryVisible: (visible: boolean) => void;
	onPlaytimeChange?: () => void;
	onFrame?: (window: Window) => void;
	isPrivate?: () => boolean;
	createFrame?: typeof createProxyFrame;
}) {
	const [hidden, setHidden] = createSignal(true);
	const [titleText, setTitleText] = createSignal('');
	const [windowedState, setWindowedState] = createSignal(false);
	const [volumeState, setVolumeState] = createSignal(readGameVolume());
	const [volumeReady, setVolumeReady] = createSignal(false);
	const [fullscreenState, setFullscreenState] = createSignal(false);
	const [statusText, setStatusText] = createSignal('');
	const [statusHidden, setStatusHidden] = createSignal(false);

	let host: HTMLElement | undefined;
	let status: HTMLElement | undefined;
	let closeButton: HTMLButtonElement | undefined;

	let element: HTMLElement;
	let frame: Awaited<ReturnType<typeof createProxyFrame>> | undefined;
	let generation = 0;
	let isWindowed = false;
	let gameVolume = readGameVolume();
	let lastVolume = gameVolume > 0 ? gameVolume : 1;
	let audio: GameAudio | undefined;
	let frameLoadTarget: HTMLIFrameElement | undefined;
	let playtimeTracker: PlaytimeTracker | undefined;
	let playtimeTimer: ReturnType<typeof setInterval> | undefined;
	let openTabAction: (() => void) | undefined;

	function onVisibilityChange() {
		playtimeTracker?.sync();
	}

	function startPlaytime(url: string) {
		if (playtimeTracker || isPrivate()) return;
		const tracker = createPlaytimeTracker({ onSave: () => onPlaytimeChange?.(), isPrivate });
		playtimeTracker = tracker;
		tracker.start(url);
		document.addEventListener('visibilitychange', onVisibilityChange);
		playtimeTimer = setInterval(() => tracker.flush(), playtimeFlushIntervalMs);
	}

	function stopPlaytime() {
		if (playtimeTimer !== undefined) {
			clearInterval(playtimeTimer);
			playtimeTimer = undefined;
		}
		document.removeEventListener('visibilitychange', onVisibilityChange);
		playtimeTracker?.stop();
		playtimeTracker = undefined;
	}

	function syncVolumeControls() {
		setVolumeState(gameVolume);
		setVolumeReady(true);
		flush();
	}

	function setTitle(value: string) {
		setTitleText(value);
		flush();
	}

	function setGameVolume(value: number) {
		gameVolume = Math.min(1, Math.max(0, value));
		if (gameVolume > 0) lastVolume = gameVolume;
		writeGameVolume(gameVolume);
		syncVolumeControls();
		audio?.setVolume(gameVolume);
	}

	function syncFullscreen() {
		setFullscreenState(document.fullscreenElement === element);
		flush();
	}

	function syncWindowed() {
		setWindowedState(isWindowed);
		element.closest('.nuggets-page-shell')?.classList.toggle('is-windowed', isWindowed);
		flush();
	}

	async function toggleWindowed() {
		const request = generation;
		if (!isWindowed && document.fullscreenElement === element) {
			try {
				await document.exitFullscreen();
			} catch {
				notify('Fullscreen is unavailable.');
				return;
			}
			syncFullscreen();
			if (request !== generation) return;
		}
		isWindowed = !isWindowed;
		syncWindowed();
	}

	async function toggleFullscreen() {
		const request = generation;
		try {
			if (document.fullscreenElement === element) {
				await document.exitFullscreen();
				syncFullscreen();
				return;
			}
			const wasWindowed = isWindowed;
			if (wasWindowed) {
				isWindowed = false;
				syncWindowed();
			}
			try {
				await element.requestFullscreen();
			} catch (error) {
				if (request === generation && wasWindowed) {
					isWindowed = true;
					syncWindowed();
				}
				throw error;
			}
			syncFullscreen();
			if (request !== generation && document.fullscreenElement === element) {
				await document.exitFullscreen();
			}
		} catch {
			notify('Fullscreen is unavailable.');
		}
	}

	function attachFrame(iframe?: HTMLIFrameElement) {
		if (!iframe) return;
		let target: Window | null;
		try {
			target = iframe.contentWindow;
		} catch {
			return;
		}
		if (target) audio?.attach(target);
	}

	function onFrameLoad() {
		attachFrame(frameLoadTarget);
	}

	function dispose() {
		generation++;
		stopPlaytime();
		document.removeEventListener('fullscreenchange', syncFullscreen);
		if (document.fullscreenElement === element) {
			void document
				.exitFullscreen()
				.catch(() => {})
				.finally(syncFullscreen);
		}
		isWindowed = false;
		syncWindowed();
		audio?.dispose();
		audio = undefined;
		frameLoadTarget?.removeEventListener('load', onFrameLoad);
		frameLoadTarget = undefined;
		frame?.dispose();
		frame = undefined;
		if (host && status) host.replaceChildren(status);
		openTabAction = undefined;
		setHidden(true);
		flush();
	}

	function closePlayer() {
		dispose();
		setLibraryVisible(true);
	}

	const controller: PlayerController = {
		setHost(value) {
			host = value;
		},
		setStatus(value) {
			status = value;
		},
		setCloseButton(value) {
			closeButton = value;
		},
		hidden: () => hidden(),
		titleText: () => titleText(),
		titleLabel: () => (titleText().trim() ? titleText() : undefined),
		windowed: () => windowedState(),
		volume: () => volumeState(),
		volumeReady: () => volumeReady(),
		muted: () => volumeState() === 0,
		fullscreen: () => fullscreenState(),
		statusText: () => statusText(),
		statusHidden: () => statusHidden(),
		openTab: () => openTabAction?.(),
		reload: () => frame?.reload(),
		toggleWindowed,
		toggleFullscreen,
		toggleMute: () => setGameVolume(gameVolume > 0 ? 0 : lastVolume || 1),
		changeVolume: (value) => setGameVolume(value),
		close: closePlayer,
	};

	const mounted = mountGamesPlayerView(controller);
	element = mounted.element;

	function destroy() {
		dispose();
		mounted.dispose();
	}

	function play(game: GameCard) {
		if (!isHttpUrl(game.url)) return;
		const url = new URL(game.url).href;
		dispose();
		const request = generation;
		const isCurrent = () => request === generation && element.isConnected;
		const gameAudio = createGameAudio();
		gameAudio.setVolume(gameVolume);
		audio = gameAudio;
		setLibraryVisible(false);
		setTitle(game.title);
		setStatusText('Loading game...');
		setStatusHidden(false);
		setHidden(false);
		flush();
		closeButton?.focus({ preventScroll: true });
		openTabAction = () => {
			closePlayer();
			onNewTab(url);
		};
		document.addEventListener('fullscreenchange', syncFullscreen);
		syncFullscreen();
		syncVolumeControls();

		void (async () => {
			try {
				const next = await createFrame({
					onNewTab,
					isPrivate,
					onFrame: (target) => {
						gameAudio.attach(target);
						onFrame?.(target);
					},
				});
				if (!isCurrent()) {
					next.dispose();
					return;
				}
				frame = next;
				next.element.title = game.title;
				next.onChange(() => {
					if (!isCurrent()) return;
					setStatusHidden(true);
					next.element.hidden = false;
					attachFrame(next.element);
					startPlaytime(url);
				});
				next.onError((message) => {
					if (!isCurrent()) return;
					stopPlaytime();
					next.element.hidden = true;
					setStatusText(message);
					setStatusHidden(false);
				});
				frameLoadTarget = next.element;
				next.element.addEventListener('load', onFrameLoad);
				host?.append(next.element);
				next.navigate(url);
			} catch (error) {
				if (!isCurrent()) return;
				stopPlaytime();
				frame?.dispose();
				frame = undefined;
				setStatusText(
					error instanceof Error
						? `Could not open the game: ${error.message}`
						: 'Could not open the game.',
				);
				setStatusHidden(false);
			}
		})();
	}

	return { element, play, close: closePlayer, dispose, destroy };
}
