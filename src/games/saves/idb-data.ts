import { openIdbDatabase } from './idb-connection';
import type { RawSaveDatabase, RawStoreRecord } from './types';
import { keyPathsEqual } from './utils';

function cloneKeyPath(value: string | string[] | null): string | string[] | null {
	return Array.isArray(value) ? [...value] : value;
}

export function storeSchemasMatch(
	existing: RawSaveDatabase['stores'],
	target: RawSaveDatabase['stores'],
): boolean {
	if (existing.length !== target.length) return false;
	const existingByName = new Map(existing.map((store) => [store.name, store]));
	for (const store of target) {
		const current = existingByName.get(store.name);
		if (!current) return false;
		if (!keyPathsEqual(current.keyPath, store.keyPath)) return false;
		if (current.autoIncrement !== store.autoIncrement) return false;
		if (current.indexes.length !== store.indexes.length) return false;
		const currentIndexes = new Map(current.indexes.map((index) => [index.name, index]));
		for (const index of store.indexes) {
			const existingIndex = currentIndexes.get(index.name);
			if (!existingIndex) return false;
			if (!keyPathsEqual(existingIndex.keyPath, index.keyPath)) return false;
			if (existingIndex.unique !== index.unique) return false;
			if (existingIndex.multiEntry !== index.multiEntry) return false;
		}
	}
	return true;
}

export function idbStoreSchema(store: IDBObjectStore): RawSaveDatabase['stores'][number] {
	return {
		name: store.name,
		keyPath: cloneKeyPath(store.keyPath),
		autoIncrement: store.autoIncrement,
		indexes: Array.from(store.indexNames).map((indexName) => {
			const index = store.index(indexName);
			return {
				name: index.name,
				keyPath: cloneKeyPath(index.keyPath) as string | string[],
				unique: index.unique,
				multiEntry: index.multiEntry,
			};
		}),
		records: [],
	};
}

export async function readDatabaseSchema(
	factory: IDBFactory,
	name: string,
): Promise<{ version: number; stores: RawSaveDatabase['stores'] }> {
	const database = await openIdbDatabase(factory, name, undefined);
	try {
		const storeNames = Array.from(database.objectStoreNames);
		const stores: RawSaveDatabase['stores'] = [];
		if (storeNames.length > 0) {
			const transaction = database.transaction(storeNames, 'readonly');
			for (const storeName of storeNames) {
				stores.push(idbStoreSchema(transaction.objectStore(storeName)));
			}
		}
		return { version: database.version, stores };
	} finally {
		database.close();
	}
}

export function createStoreSchema(
	database: IDBDatabase,
	store: RawSaveDatabase['stores'][number],
): void {
	const storeOptions: IDBObjectStoreParameters = { autoIncrement: store.autoIncrement };
	if (store.keyPath !== null) storeOptions.keyPath = store.keyPath;
	const created = database.createObjectStore(store.name, storeOptions);
	for (const index of store.indexes) {
		created.createIndex(index.name, index.keyPath, {
			unique: index.unique,
			multiEntry: index.multiEntry,
		});
	}
}

export function addIdbRecords(transaction: IDBTransaction, database: RawSaveDatabase): void {
	for (const store of database.stores) {
		if (!store.records.length) continue;
		const objectStore = transaction.objectStore(store.name);
		for (const record of store.records) {
			if (store.keyPath === null) objectStore.add(record.value, record.key);
			else objectStore.add(record.value);
		}
	}
}

export function readStoresThen(
	transaction: IDBTransaction,
	storeNames: readonly string[],
	onDone: (stores: RawSaveDatabase['stores']) => void,
	onError: (error: unknown) => void,
): void {
	if (storeNames.length === 0) {
		onDone([]);
		return;
	}
	const results: (RawSaveDatabase['stores'][number] | undefined)[] = new Array(storeNames.length);
	let remaining = storeNames.length;
	let failed = false;
	storeNames.forEach((storeName, index) => {
		const store = transaction.objectStore(storeName);
		const schema = idbStoreSchema(store);
		const records: RawStoreRecord[] = [];
		const request = store.openCursor();
		request.onsuccess = () => {
			if (failed) return;
			const cursor = request.result;
			if (cursor) {
				records.push({ key: cursor.key, value: cursor.value });
				cursor.continue();
				return;
			}
			results[index] = { ...schema, records };
			remaining--;
			if (remaining === 0) onDone(results as RawSaveDatabase['stores']);
		};
		request.onerror = () => {
			if (failed) return;
			failed = true;
			onError(request.error ?? new Error('Could not read IndexedDB records.'));
		};
	});
}

export function readAllRecords(store: IDBObjectStore): Promise<RawStoreRecord[]> {
	return new Promise((resolve, reject) => {
		const records: RawStoreRecord[] = [];
		const request = store.openCursor();
		request.onsuccess = () => {
			const cursor = request.result;
			if (!cursor) {
				resolve(records);
				return;
			}
			records.push({ key: cursor.key, value: cursor.value });
			cursor.continue();
		};
		request.onerror = () =>
			reject(request.error ?? new Error('Could not read IndexedDB records.'));
	});
}
