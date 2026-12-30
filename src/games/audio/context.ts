type AudioContextTracker = {
	readonly gains: Set<GainNode>;
	patchConstructor(name: 'AudioContext' | 'webkitAudioContext'): void;
	clearActive(): void;
	clearGains(): void;
	isActive(): boolean;
};

export function createAudioContextTracker(
	win: Window,
	getVolume: () => number,
	cleanups: (() => void)[],
	readDocument: () => Document | undefined,
	getCurrentDocument: () => Document | undefined,
	reportFrameActivity: () => void,
): AudioContextTracker {
	const gains = new Set<GainNode>();
	const activeContexts = new Set<AudioContext>();

	function trackContext(context: AudioContext) {
		try {
			let owner: object | null = Object.getPrototypeOf(context);
			let destinationDescriptor: PropertyDescriptor | undefined;
			while (
				owner &&
				!(destinationDescriptor = Object.getOwnPropertyDescriptor(owner, 'destination'))
			) {
				owner = Object.getPrototypeOf(owner);
			}
			if (!destinationDescriptor?.get) return;
			const destination = destinationDescriptor.get.call(context);
			const gain = context.createGain();
			gain.gain.value = getVolume();
			gain.connect(destination);
			Object.defineProperties(gain, {
				maxChannelCount: { configurable: true, get: () => destination.maxChannelCount },
				channelCount: {
					configurable: true,
					get: () => destination.channelCount,
					set: (count: number) => {
						destination.channelCount = count;
					},
				},
			});
			const previousDestination = Object.getOwnPropertyDescriptor(context, 'destination');
			Object.defineProperty(context, 'destination', {
				configurable: true,
				get: () => gain,
			});
			gains.add(gain);
			const onStateChange = () => {
				try {
					if (context.state === 'running') activeContexts.add(context);
					else activeContexts.delete(context);
				} catch {
					activeContexts.delete(context);
				}
				reportFrameActivity();
			};
			try {
				context.addEventListener('statechange', onStateChange);
				cleanups.push(() => {
					try {
						context.removeEventListener('statechange', onStateChange);
					} catch {}
				});
			} catch {}
			onStateChange();
			cleanups.push(() => {
				try {
					if (previousDestination) {
						Object.defineProperty(context, 'destination', previousDestination);
					} else {
						delete (context as unknown as Record<string, unknown>).destination;
					}
				} catch {}
			});
		} catch {}
	}

	function patchAudioContext(name: 'AudioContext' | 'webkitAudioContext') {
		const target = win as unknown as Record<string, unknown>;
		const original = target[name];
		if (typeof original !== 'function') return;
		const Wrapped = function (...args: unknown[]) {
			const context = Reflect.construct(original, args) as AudioContext;
			trackContext(context);
			return context;
		};
		Wrapped.prototype = (original as typeof AudioContext).prototype;
		Object.setPrototypeOf(Wrapped, original);
		try {
			target[name] = Wrapped;
			cleanups.push(() => {
				if (readDocument() !== getCurrentDocument()) return;
				if (target[name] === Wrapped) target[name] = original;
			});
		} catch {}
	}

	return {
		gains,
		patchConstructor: patchAudioContext,
		clearActive() {
			activeContexts.clear();
		},
		clearGains() {
			gains.clear();
		},
		isActive() {
			return activeContexts.size > 0;
		},
	};
}
