export type NavigationKind = 'navigate' | 'replace' | 'traverse';

export type PageHistoryEntry = {
	url: string;
	state: unknown;
};

type PageHistoryEvent = {
	url: string;
	state?: unknown;
	length?: number;
	requested?: boolean;
	navigationType?: string | null;
};

type PageHistoryResult = {
	kind: NavigationKind;
	changed: boolean;
};

function normalizeUrl(value: string): string {
	try {
		return new URL(value).href;
	} catch {
		return value;
	}
}

function sameUrl(a: string, b: string): boolean {
	return a === b || normalizeUrl(a) === normalizeUrl(b);
}

export class PageHistory {
	private entries: PageHistoryEntry[];
	private index: number;
	private length: number;

	constructor(url: string, state: unknown = null, length = 1) {
		this.entries = [{ url, state }];
		this.index = 0;
		this.length = length;
	}

	get current(): PageHistoryEntry {
		return this.entries[this.index]!;
	}

	get entryCount(): number {
		return this.entries.length;
	}

	get currentIndex(): number {
		return this.index;
	}

	get historyLength(): number {
		return this.length;
	}

	entriesSnapshot(): PageHistoryEntry[] {
		return this.entries.map((entry) => ({ ...entry }));
	}

	entryAt(index: number): PageHistoryEntry | undefined {
		const entry = this.entries[index];
		return entry ? { ...entry } : undefined;
	}

	push(url: string, state: unknown = null, length?: number): void {
		this.entries = this.entries.slice(0, this.index + 1);
		this.entries.push({ url, state });
		this.index = this.entries.length - 1;
		if (typeof length === 'number') this.length = length;
	}

	replace(url: string, state: unknown = null, length?: number): void {
		this.entries[this.index] = { url, state };
		if (typeof length === 'number') this.length = length;
	}

	pop(event: PageHistoryEvent): PageHistoryResult {
		const { url, state = null, length, requested, navigationType } = event;
		if (sameUrl(url, this.current.url)) {
			if (typeof length === 'number') this.length = length;
			return { kind: 'traverse', changed: false };
		}

		let kind: NavigationKind;
		if (navigationType === 'traverse') kind = 'traverse';
		else if (navigationType === 'push') kind = 'navigate';
		else if (navigationType === 'replace') kind = 'replace';
		else if (requested) kind = 'traverse';
		else if (typeof length === 'number' && length > this.length) kind = 'navigate';
		else if (this.findNearby(url) !== undefined) kind = 'traverse';
		else kind = 'navigate';

		if (kind === 'replace') {
			this.replace(url, state, length);
			return { kind, changed: true };
		}

		if (kind === 'traverse') {
			const target = this.findNearby(url);
			if (target !== undefined) {
				this.index = target;
				this.entries[target] = { url, state };
				if (typeof length === 'number') this.length = length;
				return { kind, changed: true };
			}
		}

		this.push(url, state, length);
		return { kind, changed: true };
	}

	moveTo(index: number): boolean {
		if (index < 0 || index >= this.entries.length) return false;
		this.index = index;
		return true;
	}

	findTarget(url: string, direction?: 'back' | 'forward'): number | undefined {
		if (direction) {
			const preferred = direction === 'forward' ? this.index + 1 : this.index - 1;
			const entry = this.entries[preferred];
			if (entry && sameUrl(entry.url, url)) return preferred;
		}
		let best: number | undefined;
		let bestDistance = Number.POSITIVE_INFINITY;
		for (let index = 0; index < this.entries.length; index++) {
			if (index === this.index) continue;
			if (!sameUrl(this.entries[index]!.url, url)) continue;
			const distance = Math.abs(index - this.index);
			if (distance < bestDistance) {
				best = index;
				bestDistance = distance;
			}
		}
		return best;
	}

	private findNearby(url: string): number | undefined {
		for (const offset of [-1, 1]) {
			const index = this.index + offset;
			const entry = this.entries[index];
			if (entry && sameUrl(entry.url, url)) return index;
		}
		return this.findTarget(url);
	}
}
