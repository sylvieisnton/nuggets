import { isRecord } from '../../shared/utils';
import {
	gameCollectionsKey,
	maxCollectionGames,
	maxCollectionNameLength,
	maxCollections,
	normalizePreferenceUrl,
	normalizeUrlList,
	readJson,
	writeJson,
} from './common';

export type GameCollection = {
	id: string;
	name: string;
	games: string[];
};

function readCollectionName(value: unknown): string {
	if (typeof value !== 'string') return '';
	return value.trim().slice(0, maxCollectionNameLength);
}

function createCollectionId(): string {
	return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function parseCollection(value: unknown): GameCollection | undefined {
	if (!isRecord(value)) return undefined;
	const id = typeof value.id === 'string' ? value.id.trim().slice(0, 80) : '';
	const name = readCollectionName(value.name);
	if (!id || !name) return undefined;
	return { id, name, games: normalizeUrlList(value.games).slice(0, maxCollectionGames) };
}

function normalizeCollections(values: readonly GameCollection[]): GameCollection[] {
	const collections: GameCollection[] = [];
	const ids = new Set<string>();
	const names = new Set<string>();
	for (const value of values) {
		const collection = parseCollection(value);
		if (!collection) continue;
		const lowerName = collection.name.toLowerCase();
		if (ids.has(collection.id) || names.has(lowerName)) continue;
		ids.add(collection.id);
		names.add(lowerName);
		collections.push(collection);
		if (collections.length >= maxCollections) break;
	}
	return collections;
}

export function readCollections(): GameCollection[] {
	const raw = readJson(gameCollectionsKey);
	if (!Array.isArray(raw)) return [];
	return normalizeCollections(raw as GameCollection[]);
}

export function writeCollections(collections: readonly GameCollection[]): void {
	writeJson(gameCollectionsKey, normalizeCollections(collections));
}

export function createCollection(
	name: string,
	id = createCollectionId(),
): GameCollection | undefined {
	const clean = readCollectionName(name);
	const cleanId = id.trim().slice(0, 80);
	if (!clean || !cleanId) return undefined;
	const collections = readCollections();
	if (collections.length >= maxCollections) return undefined;
	if (collections.some((collection) => collection.id === cleanId)) return undefined;
	if (collections.some((collection) => collection.name.toLowerCase() === clean.toLowerCase())) {
		return undefined;
	}
	const collection: GameCollection = { id: cleanId, name: clean, games: [] };
	writeCollections([...collections, collection]);
	return collection;
}

export function renameCollection(id: string, name: string): boolean {
	const clean = readCollectionName(name);
	if (!clean) return false;
	const collections = readCollections();
	const target = collections.find((collection) => collection.id === id);
	if (!target) return false;
	if (
		collections.some(
			(collection) =>
				collection.id !== id && collection.name.toLowerCase() === clean.toLowerCase(),
		)
	) {
		return false;
	}
	target.name = clean;
	writeCollections(collections);
	return true;
}

export function deleteCollection(id: string): boolean {
	const collections = readCollections();
	const next = collections.filter((collection) => collection.id !== id);
	if (next.length === collections.length) return false;
	writeCollections(next);
	return true;
}

function applyMembership(
	collections: GameCollection[],
	target: GameCollection,
	url: string,
	included: boolean,
): boolean {
	const index = target.games.indexOf(url);
	if (included) {
		if (index !== -1) return true;
		if (target.games.length >= maxCollectionGames) return false;
		target.games.push(url);
	} else {
		if (index === -1) return false;
		target.games.splice(index, 1);
	}
	writeCollections(collections);
	return true;
}

export function setGameInCollection(id: string, url: string, included: boolean): boolean {
	const normalized = normalizePreferenceUrl(url);
	if (!normalized) return false;
	const collections = readCollections();
	const target = collections.find((collection) => collection.id === id);
	return target !== undefined && applyMembership(collections, target, normalized, included);
}

export function toggleGameInCollection(id: string, url: string): boolean | undefined {
	const normalized = normalizePreferenceUrl(url);
	if (!normalized) return undefined;
	const collections = readCollections();
	const target = collections.find((collection) => collection.id === id);
	if (!target) return undefined;
	const included = !target.games.includes(normalized);
	const stored = normalizePreferenceUrl(normalized) ?? normalized;
	return applyMembership(collections, target, stored, included) ? included : !included;
}
