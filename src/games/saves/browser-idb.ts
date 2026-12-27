import {
	callIdbDatabases,
	deleteIdbDatabase,
	listIdbDatabaseNames,
	openIdbDatabase,
	type OpenIdbOptions,
} from './idb-connection';
import { idbStoreSchema, readAllRecords, readDatabaseSchema, storeSchemasMatch } from './idb-data';
import { replaceIdbDatabaseData, upgradeIdbDatabase } from './idb-write';
import type {
	DatabaseWriteResult,
	DeleteDatabaseOptions,
	RawSaveDatabase,
	SaveEnvironment,
	SaveIndexedDBBackend,
	SaveStorage,
	WriteDatabaseOptions,
} from './types';
import { abortError } from './utils';

export function createBrowserIndexedDB(
	factory: IDBFactory | undefined = typeof indexedDB !== 'undefined' ? indexedDB : undefined,
): SaveIndexedDBBackend {
	const requireFactory = (): IDBFactory => {
		if (!factory) throw new Error('IndexedDB is not available.');
		return factory;
	};
	return {
		atomicWrites: true,
		async listDatabases() {
			const current = requireFactory();
			const databases = await callIdbDatabases(current);
			return databases
				.filter(
					(database): database is { name: string; version: number } =>
						typeof database.name === 'string' && typeof database.version === 'number',
				)
				.map((database) => ({ name: database.name, version: database.version }));
		},
		async readDatabase(name: string): Promise<RawSaveDatabase> {
			const current = requireFactory();
			if (typeof current.databases === 'function') {
				const names = await listIdbDatabaseNames(current);
				if (!names.has(name)) throw new Error(`Database "${name}" does not exist.`);
			}
			const database = await openIdbDatabase(current, name, undefined);
			try {
				const stores: RawSaveDatabase['stores'] = [];
				for (const storeName of Array.from(database.objectStoreNames)) {
					const transaction = database.transaction(storeName, 'readonly');
					const store = transaction.objectStore(storeName);
					const schema = idbStoreSchema(store);
					const records = await readAllRecords(store);
					stores.push({ ...schema, records });
				}
				return { name, version: database.version, stores };
			} finally {
				database.close();
			}
		},
		async writeDatabase(
			name: string,
			database: RawSaveDatabase,
			writeOptions: WriteDatabaseOptions = {},
		): Promise<DatabaseWriteResult> {
			const current = requireFactory();
			if (writeOptions.signal?.aborted) throw abortError();
			const names =
				typeof current.databases === 'function'
					? await listIdbDatabaseNames(current)
					: undefined;
			const openOptions: OpenIdbOptions = {
				signal: writeOptions.signal,
				onBlocked: writeOptions.onBlocked,
			};
			if (names && !names.has(name)) {
				return upgradeIdbDatabase(current, name, database, openOptions);
			}
			const existing = await readDatabaseSchema(current, name);
			if (
				names === undefined &&
				existing.version === 1 &&
				existing.stores.length === 0 &&
				database.version === 1 &&
				database.stores.length > 0
			) {
				await deleteIdbDatabase(current, name, writeOptions.onBlocked);
				return upgradeIdbDatabase(current, name, database, openOptions);
			}
			if (
				existing.version === database.version &&
				storeSchemasMatch(existing.stores, database.stores)
			) {
				return replaceIdbDatabaseData(current, name, database, openOptions);
			}
			if (existing.version < database.version) {
				return upgradeIdbDatabase(current, name, database, openOptions);
			}
			if (writeOptions.allowRecreate) {
				await deleteIdbDatabase(current, name, writeOptions.onBlocked);
				return upgradeIdbDatabase(current, name, database, openOptions);
			}
			if (existing.version > database.version) {
				throw new Error(
					`Database "${database.name}" has version ${existing.version}, which is newer than the backup version ${database.version}; it cannot be restored without deleting it.`,
				);
			}
			throw new Error(
				`Database "${database.name}" has a different structure than the backup; it cannot be restored without deleting it.`,
			);
		},
		async deleteDatabase(
			name: string,
			deleteOptions: DeleteDatabaseOptions = {},
		): Promise<void> {
			await deleteIdbDatabase(requireFactory(), name, deleteOptions.onBlocked);
		},
	};
}

function defaultLocalStorage(): SaveStorage {
	try {
		if (typeof localStorage !== 'undefined') return localStorage;
	} catch {}
	throw new Error('Local storage is not available.');
}

export function defaultSaveEnvironment(): SaveEnvironment {
	return {
		localStorage: defaultLocalStorage(),
		indexedDB: createBrowserIndexedDB(),
	};
}
