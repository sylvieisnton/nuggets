import { storage } from '../shared/storage';

export const tabSleepTimeKey = 'tabSleepTime';

export const tabSleepPinnedKey = 'tabSleepPinned';

export const tabSleepChoices = [
	'Off',
	'5 minutes',
	'15 minutes',
	'30 minutes',
	'60 minutes',
] as const;
export const tabSleepDefaultChoice: (typeof tabSleepChoices)[number] = '30 minutes';
export const tabSleepPinnedChoices = ['Off', 'On'] as const;

type TabSleepMinutes = 0 | 5 | 15 | 30 | 60;

export function parseTabSleepMinutes(value: string | undefined): TabSleepMinutes {
	const text = (value ?? '').trim().toLowerCase();
	if (!text) return 30;
	if (text === 'off' || text === 'never') return 0;
	const match = /^(\d+)/.exec(text);
	const minutes = match ? Number(match[1]) : Number.NaN;
	if (minutes === 0) return 0;
	if (minutes === 5) return 5;
	if (minutes === 15) return 15;
	if (minutes === 30) return 30;
	if (minutes === 60) return 60;
	return 30;
}

export function tabSleepMinutes(): TabSleepMinutes {
	return parseTabSleepMinutes(storage[tabSleepTimeKey]);
}

export function sleepDelayMs(minutes: TabSleepMinutes): number {
	return minutes * 60000;
}

export function tabSleepPinnedEnabled(
	value: string | undefined = storage[tabSleepPinnedKey],
): boolean {
	const text = (value ?? '').trim().toLowerCase();
	return text === 'on' || text === 'true' || text === '1';
}

export type TabSleepState = {
	active: boolean;
	pinned: boolean;
	playing: boolean;
	formTyped: boolean;
	sleepable: boolean;
	allowPinned?: boolean;
};

export function canSleepTab(state: TabSleepState): boolean {
	if (state.active || !state.sleepable) return false;
	if (state.playing || state.formTyped) return false;
	if (state.pinned && !state.allowPinned) return false;
	return true;
}

export function tabIsIdle(lastActive: number, now: number, delay: number): boolean {
	if (!(delay > 0)) return false;
	if (!Number.isFinite(lastActive) || !Number.isFinite(now)) return false;
	return now - lastActive >= delay;
}

type TabLabelState = {
	muted?: boolean;
	sleeping?: boolean;
	playing?: boolean;
	private?: boolean;
};

export function formatTabLabel(title: string, state: TabLabelState = {}): string {
	const marks: string[] = [];
	if (state.playing) marks.push('playing audio');
	if (state.muted) marks.push('muted');
	if (state.sleeping) marks.push('sleeping');
	if (state.private) marks.push('private');
	if (!marks.length) return title;
	return `${title || 'Tab'} (${marks.join(', ')})`;
}

const watchedDocuments = new WeakSet<Document>();

type DirtyInputTarget = Element | Document;

export function watchFormInput(win: Window, onInput: (document: Document) => void): void {
	try {
		const doc = win.document;
		if (watchedDocuments.has(doc)) return;
		watchedDocuments.add(doc);
		const listener = (event: Event) => {
			const target = event.composedPath()[0] ?? event.target;
			if (!event.isTrusted || !isFormInputTarget(target)) return;
			onInput((target as Element).ownerDocument ?? doc);
		};
		doc.addEventListener('input', listener, true);
		doc.addEventListener('change', listener, true);
	} catch {}
}

function isLiveDirtyTarget(target: DirtyInputTarget): boolean {
	if (target.nodeType === 9) return Boolean((target as Document).defaultView);
	const element = target as Element;
	return element.isConnected && Boolean(element.ownerDocument?.defaultView);
}

export function hasLiveInput<T extends DirtyInputTarget>(inputs: Set<T>): boolean {
	for (const target of inputs) {
		if (!isLiveDirtyTarget(target)) inputs.delete(target);
	}
	return inputs.size > 0;
}

export function isFormInputTarget(target: unknown): boolean {
	if (!target || typeof target !== 'object') return false;
	const element = target as { tagName?: unknown; isContentEditable?: unknown };
	if (typeof element.tagName === 'string') {
		const tag = element.tagName.toUpperCase();
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
	}
	return element.isContentEditable === true;
}
