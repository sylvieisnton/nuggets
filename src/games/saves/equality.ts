import { idbKeySignature, isValidIdbKey } from './keys';
import type { RawSaveDatabase, RawStoreRecord } from './types';
import { keyPathsEqual } from './utils';

function binaryBytesEqual(
	first: ArrayBuffer | ArrayBufferView,
	second: ArrayBuffer | ArrayBufferView,
): boolean {
	const firstBytes =
		first instanceof ArrayBuffer
			? new Uint8Array(first)
			: new Uint8Array(first.buffer, first.byteOffset, first.byteLength);
	const secondBytes =
		second instanceof ArrayBuffer
			? new Uint8Array(second)
			: new Uint8Array(second.buffer, second.byteOffset, second.byteLength);
	if (firstBytes.byteLength !== secondBytes.byteLength) return false;
	for (let index = 0; index < firstBytes.byteLength; index++) {
		if (firstBytes[index] !== secondBytes[index]) return false;
	}
	return true;
}

async function blobBytesEqual(first: Blob, second: Blob): Promise<boolean> {
	if (first.type !== second.type || first.size !== second.size) return false;
	if (!first.size) return true;
	return binaryBytesEqual(
		new Uint8Array(await first.arrayBuffer()),
		new Uint8Array(await second.arrayBuffer()),
	);
}

async function saveValuesEqual(
	first: unknown,
	second: unknown,
	seen: Map<object, object> = new Map(),
): Promise<boolean> {
	if (Object.is(first, second)) return true;
	if (first === null || second === null) return false;
	if (typeof first !== 'object' || typeof second !== 'object') return false;
	const cached = seen.get(first);
	if (cached) return cached === second;
	if (seen.get(second) === first) return true;
	if (typeof Blob !== 'undefined' && first instanceof Blob) {
		if (!(second instanceof Blob)) return false;
		if (typeof File !== 'undefined' && (first instanceof File || second instanceof File)) {
			if (!(first instanceof File) || !(second instanceof File)) return false;
			if (first.name !== second.name || first.lastModified !== second.lastModified)
				return false;
		}
		return blobBytesEqual(first, second);
	}
	if (first instanceof Date || second instanceof Date) {
		return (
			first instanceof Date &&
			second instanceof Date &&
			Object.is(first.getTime(), second.getTime())
		);
	}
	if (first instanceof RegExp || second instanceof RegExp) {
		return (
			first instanceof RegExp &&
			second instanceof RegExp &&
			first.source === second.source &&
			first.flags === second.flags
		);
	}
	if (
		first instanceof ArrayBuffer ||
		ArrayBuffer.isView(first) ||
		second instanceof ArrayBuffer ||
		ArrayBuffer.isView(second)
	) {
		if (!(first instanceof ArrayBuffer || ArrayBuffer.isView(first))) return false;
		if (!(second instanceof ArrayBuffer || ArrayBuffer.isView(second))) return false;
		if (first.constructor !== second.constructor) return false;
		return binaryBytesEqual(first, second);
	}
	if (Array.isArray(first) || Array.isArray(second)) {
		if (!Array.isArray(first) || !Array.isArray(second)) return false;
		if (first.length !== second.length) return false;
		seen.set(first, second);
		for (let index = 0; index < first.length; index++) {
			if (Object.hasOwn(first, index) !== Object.hasOwn(second, index)) return false;
			if (!(await saveValuesEqual(first[index], second[index], seen))) return false;
		}
		return true;
	}
	if (first instanceof Map || second instanceof Map) {
		if (!(first instanceof Map) || !(second instanceof Map)) return false;
		if (first.size !== second.size) return false;
		seen.set(first, second);
		const secondEntries = [...second.entries()];
		let index = 0;
		for (const [key, value] of first) {
			const [otherKey, otherValue] = secondEntries[index++];
			if (!(await saveValuesEqual(key, otherKey, seen))) return false;
			if (!(await saveValuesEqual(value, otherValue, seen))) return false;
		}
		return true;
	}
	if (first instanceof Set || second instanceof Set) {
		if (!(first instanceof Set) || !(second instanceof Set)) return false;
		if (first.size !== second.size) return false;
		seen.set(first, second);
		const secondValues = [...second.values()];
		let index = 0;
		for (const item of first) {
			if (!(await saveValuesEqual(item, secondValues[index++], seen))) return false;
		}
		return true;
	}
	seen.set(first, second);
	const firstKeys = Object.keys(first);
	const secondKeys = Object.keys(second);
	if (firstKeys.length !== secondKeys.length) return false;
	const firstRecord = first as Record<string, unknown>;
	const secondRecord = second as Record<string, unknown>;
	for (const key of firstKeys) {
		if (!Object.hasOwn(second, key)) return false;
		if (!(await saveValuesEqual(firstRecord[key], secondRecord[key], seen))) return false;
	}
	return true;
}

export async function rawDatabasesEqual(
	first: RawSaveDatabase,
	second: RawSaveDatabase,
): Promise<boolean> {
	if (first.version !== second.version) return false;
	if (first.stores.length !== second.stores.length) return false;
	const secondStores = new Map(second.stores.map((store) => [store.name, store]));
	for (const store of first.stores) {
		const other = secondStores.get(store.name);
		if (!other) return false;
		if (!keyPathsEqual(store.keyPath, other.keyPath)) return false;
		if (store.autoIncrement !== other.autoIncrement) return false;
		if (store.indexes.length !== other.indexes.length) return false;
		const otherIndexes = new Map(other.indexes.map((index) => [index.name, index]));
		for (const index of store.indexes) {
			const otherIndex = otherIndexes.get(index.name);
			if (!otherIndex) return false;
			if (!keyPathsEqual(index.keyPath, otherIndex.keyPath)) return false;
			if (index.unique !== otherIndex.unique || index.multiEntry !== otherIndex.multiEntry) {
				return false;
			}
		}
		if (store.records.length !== other.records.length) return false;
		const otherRecords = new Map<string, RawStoreRecord>();
		for (const record of other.records) {
			if (!isValidIdbKey(record.key)) return false;
			otherRecords.set(idbKeySignature(record.key), record);
		}
		if (otherRecords.size !== other.records.length) return false;
		for (const record of store.records) {
			if (!isValidIdbKey(record.key)) return false;
			const match = otherRecords.get(idbKeySignature(record.key));
			if (!match) return false;
			if (!(await saveValuesEqual(record.value, match.value))) return false;
		}
	}
	return true;
}
