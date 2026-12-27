import { addPlaytime, normalizePreferenceUrl } from './preferences';

export type PlaytimeTracker = {
	readonly url: string | undefined;
	start(url: string): void;
	stop(): void;
	sync(): void;
	flush(): void;
};

type PlaytimeTrackerOptions = {
	now?: () => number;
	isVisible?: () => boolean;
	isPrivate?: () => boolean;
	onSave?: (url: string, seconds: number) => void;
};

function documentVisible(): boolean {
	return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

export function createPlaytimeTracker(options: PlaytimeTrackerOptions = {}): PlaytimeTracker {
	const now = options.now ?? (() => Date.now());
	const isVisible = options.isVisible ?? documentVisible;
	const isPrivate = options.isPrivate ?? (() => false);
	let url: string | undefined;
	let startedAt: number | undefined;

	function accumulate(): void {
		if (!url || startedAt === undefined) return;
		const start = startedAt;
		const timestamp = now();
		startedAt = undefined;
		if (isPrivate()) return;
		const seconds = Math.max(0, timestamp - start) / 1000;
		if (!Number.isFinite(seconds) || seconds <= 0) return;
		addPlaytime(url, seconds, timestamp);
		options.onSave?.(url, seconds);
	}

	return {
		get url() {
			return url;
		},
		start(nextUrl: string) {
			accumulate();
			if (isPrivate()) {
				url = undefined;
				return;
			}
			url = normalizePreferenceUrl(nextUrl);
			if (url && isVisible()) startedAt = now();
		},
		stop() {
			accumulate();
			url = undefined;
		},
		sync() {
			if (!url || isPrivate()) return;
			if (isVisible()) {
				if (startedAt === undefined) startedAt = now();
			} else {
				accumulate();
			}
		},
		flush() {
			if (startedAt === undefined || isPrivate()) return;
			accumulate();
			if (url && isVisible()) startedAt = now();
		},
	};
}
