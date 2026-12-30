import type { Entry } from '../shared/storage';

export const historyLimit = 1000;

let historyUndoGeneration = 0;

export function beginHistoryUndo(): number {
	historyUndoGeneration += 1;
	return historyUndoGeneration;
}

export function invalidateHistoryUndo(): void {
	historyUndoGeneration += 1;
}

export function isHistoryUndoCurrent(token: number): boolean {
	return token === historyUndoGeneration;
}

function timeOf(entry: Entry): number {
	return typeof entry.time === 'number' && Number.isFinite(entry.time) ? entry.time : -Infinity;
}

function keepNewest(entries: Entry[], indexByUrl: Map<string, number>, entry: Entry): void {
	const index = indexByUrl.get(entry.url);
	if (index === undefined) {
		indexByUrl.set(entry.url, entries.length);
		entries.push(entry);
	} else if (timeOf(entry) > timeOf(entries[index])) {
		entries[index] = entry;
	}
}

function newestFirst(a: Entry, b: Entry): number {
	return timeOf(b) - timeOf(a) || 0;
}

export function mergeHistorySnapshot(
	live: readonly Entry[],
	snapshot: readonly Entry[],
	limit = historyLimit,
): Entry[] {
	const merged: Entry[] = [];
	const indexByUrl = new Map<string, number>();
	for (const entry of live) keepNewest(merged, indexByUrl, entry);

	const additions: Entry[] = [];
	const additionIndexByUrl = new Map<string, number>();
	for (const entry of snapshot) {
		const target = indexByUrl.has(entry.url) ? merged : additions;
		keepNewest(target, target === merged ? indexByUrl : additionIndexByUrl, entry);
	}

	const accepted = additions.sort(newestFirst).slice(0, Math.max(0, limit - merged.length));
	return [...merged, ...accepted].sort(newestFirst);
}
