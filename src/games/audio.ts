import { installFrameAudio } from './audio/frame';
import type { FrameAudio } from './audio/dom';
import { clampGameVolume, mediaSelector } from './audio/media';

export { clampGameVolume, mediaSelector };

export type GameAudio = {
	attach(window: Window): void;
	setVolume(volume: number): void;
	dispose(): void;
};

type GameAudioOptions = {
	onActivity?: (playing: boolean) => void;
};

export function createGameAudio(options: GameAudioOptions = {}): GameAudio {
	let volume = 1;
	let playing = false;
	const frames = new Map<Window, FrameAudio>();
	const playingFrames = new Set<Window>();

	function reportActivity() {
		const next = playingFrames.size > 0;
		if (next === playing) return;
		playing = next;
		try {
			options.onActivity?.(playing);
		} catch {}
	}

	function setFramePlaying(win: Window, isPlaying: boolean) {
		if (isPlaying) playingFrames.add(win);
		else playingFrames.delete(win);
		reportActivity();
	}

	function disposeFrame(win: Window) {
		const audio = frames.get(win);
		if (!audio) return;
		frames.delete(win);
		playingFrames.delete(win);
		try {
			audio.dispose();
		} catch {}
		reportActivity();
	}

	function installWindow(win: Window): FrameAudio {
		return installFrameAudio({
			win,
			getVolume: () => volume,
			setFramePlaying,
			disposeFrame,
			attachWindow,
		});
	}

	function attachWindow(win: Window): void {
		let audio = frames.get(win);
		if (!audio) {
			audio = installWindow(win);
			frames.set(win, audio);
		}
		let doc: Document | undefined;
		try {
			doc = win.document;
		} catch {
			return;
		}
		if (!doc) return;
		audio.attachDocument(doc);
		audio.setVolume(volume);
	}

	return {
		attach(win: Window) {
			if (!win) return;
			try {
				attachWindow(win);
			} catch {}
		},
		setVolume(next: number) {
			volume = clampGameVolume(next);
			for (const audio of frames.values()) audio.setVolume(volume);
		},
		dispose() {
			for (const audio of frames.values()) {
				try {
					audio.dispose();
				} catch {}
			}
			frames.clear();
			playingFrames.clear();
			reportActivity();
		},
	};
}
