export const mediaSelector = 'audio, video';

export const mediaEvents = [
	'play',
	'playing',
	'pause',
	'ended',
	'emptied',
	'loadedmetadata',
	'volumechange',
];

export function clampGameVolume(value: number): number {
	if (!Number.isFinite(value)) return 1;
	return Math.min(1, Math.max(0, value));
}

type MediaTracker = {
	readonly media: Set<HTMLMediaElement>;
	apply(element: HTMLMediaElement): void;
	remove(element: HTMLMediaElement): void;
	refresh(): void;
	clear(): void;
	resetNativeHandles(): void;
	isPlaying(): boolean;
	patchPrototypes(): void;
};

export function createMediaTracker(
	win: Window,
	getVolume: () => number,
	cleanups: (() => void)[],
	reportFrameActivity: () => void,
): MediaTracker {
	const media = new Set<HTMLMediaElement>();
	const requestedVolume = new WeakMap<HTMLMediaElement, number>();
	const requestedMuted = new WeakMap<HTMLMediaElement, boolean>();
	let nativeVolumeGet: ((this: HTMLMediaElement) => number) | undefined;
	let nativeVolumeSet: ((this: HTMLMediaElement, value: number) => void) | undefined;
	let nativeMutedGet: ((this: HTMLMediaElement) => boolean) | undefined;
	let nativeMutedSet: ((this: HTMLMediaElement, value: boolean) => void) | undefined;
	const playingMedia = new Set<HTMLMediaElement>();
	const watchedMedia = new WeakSet<HTMLMediaElement>();

	function watchMedia(element: HTMLMediaElement) {
		if (watchedMedia.has(element)) return;
		watchedMedia.add(element);
		try {
			for (const type of mediaEvents) element.addEventListener(type, refreshMediaActivity);
			cleanups.push(() => {
				watchedMedia.delete(element);
				try {
					for (const type of mediaEvents)
						element.removeEventListener(type, refreshMediaActivity);
				} catch {}
			});
		} catch {}
	}

	function mediaIsPlaying(element: HTMLMediaElement): boolean {
		try {
			if (typeof element.paused !== 'boolean' || typeof element.ended !== 'boolean')
				return false;
			return !element.paused && !element.ended && !element.muted;
		} catch {
			return false;
		}
	}

	function refreshMediaActivity() {
		for (const element of [...playingMedia]) {
			if (!media.has(element) || !mediaIsPlaying(element)) playingMedia.delete(element);
		}
		for (const element of media) {
			if (mediaIsPlaying(element)) playingMedia.add(element);
		}
		reportFrameActivity();
	}

	function applyMedia(element: HTMLMediaElement) {
		media.add(element);
		watchMedia(element);
		if (!requestedVolume.has(element) && nativeVolumeGet) {
			try {
				requestedVolume.set(
					element,
					clampGameVolume(Number(nativeVolumeGet.call(element))),
				);
			} catch {}
		}
		if (!requestedMuted.has(element) && nativeMutedGet) {
			try {
				requestedMuted.set(element, Boolean(nativeMutedGet.call(element)));
			} catch {}
		}
		const requested = requestedVolume.get(element) ?? 1;
		const muted = requestedMuted.get(element) ?? false;
		try {
			const nextVolume = Math.min(1, Math.max(0, requested * getVolume()));
			if (nativeVolumeSet) nativeVolumeSet.call(element, nextVolume);
			else element.volume = nextVolume;
		} catch {}
		try {
			const nextMuted = muted || getVolume() === 0;
			if (nativeMutedSet) nativeMutedSet.call(element, nextMuted);
			else element.muted = nextMuted;
		} catch {}
		refreshMediaActivity();
	}

	function patchPlay(proto: HTMLMediaElement) {
		const descriptor = Object.getOwnPropertyDescriptor(proto, 'play');
		const nativePlay: unknown = descriptor?.value;
		if (typeof nativePlay !== 'function' || !descriptor?.configurable) return;
		try {
			Object.defineProperty(proto, 'play', {
				...descriptor,
				value(this: HTMLMediaElement) {
					applyMedia(this);
					return Reflect.apply(nativePlay, this, []);
				},
			});
			cleanups.push(() => {
				try {
					Object.defineProperty(proto, 'play', descriptor);
				} catch {}
			});
		} catch {}
	}

	function patchMediaElement() {
		const mediaElement = (win as Window & typeof globalThis).HTMLMediaElement;
		const proto = mediaElement?.prototype;
		if (!proto) return;
		patchPlay(proto);
		const volumeDescriptor = Object.getOwnPropertyDescriptor(proto, 'volume');
		if (volumeDescriptor?.get && volumeDescriptor.set && volumeDescriptor.configurable) {
			nativeVolumeGet = volumeDescriptor.get;
			nativeVolumeSet = volumeDescriptor.set;
			try {
				Object.defineProperty(proto, 'volume', {
					configurable: true,
					enumerable: volumeDescriptor.enumerable,
					get() {
						return requestedVolume.get(this as HTMLMediaElement) ?? 1;
					},
					set(value: number) {
						requestedVolume.set(
							this as HTMLMediaElement,
							clampGameVolume(Number(value)),
						);
						applyMedia(this as HTMLMediaElement);
					},
				});
				cleanups.push(() => {
					try {
						Object.defineProperty(proto, 'volume', volumeDescriptor);
					} catch {}
				});
			} catch {
				nativeVolumeSet = undefined;
			}
		}
		const mutedDescriptor = Object.getOwnPropertyDescriptor(proto, 'muted');
		if (mutedDescriptor?.get && mutedDescriptor.set && mutedDescriptor.configurable) {
			nativeMutedGet = mutedDescriptor.get;
			nativeMutedSet = mutedDescriptor.set;
			try {
				Object.defineProperty(proto, 'muted', {
					configurable: true,
					enumerable: mutedDescriptor.enumerable,
					get() {
						return requestedMuted.get(this as HTMLMediaElement) ?? false;
					},
					set(value: boolean) {
						requestedMuted.set(this as HTMLMediaElement, Boolean(value));
						applyMedia(this as HTMLMediaElement);
					},
				});
				cleanups.push(() => {
					try {
						Object.defineProperty(proto, 'muted', mutedDescriptor);
					} catch {}
				});
			} catch {
				nativeMutedSet = undefined;
			}
		}
	}

	return {
		media,
		apply: applyMedia,
		remove(element: HTMLMediaElement) {
			media.delete(element);
		},
		refresh: refreshMediaActivity,
		clear() {
			media.clear();
			playingMedia.clear();
		},
		resetNativeHandles() {
			nativeVolumeGet = undefined;
			nativeVolumeSet = undefined;
			nativeMutedGet = undefined;
			nativeMutedSet = undefined;
		},
		isPlaying() {
			return playingMedia.size > 0;
		},
		patchPrototypes: patchMediaElement,
	};
}
