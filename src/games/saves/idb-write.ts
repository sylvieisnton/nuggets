import { addIdbRecords, createStoreSchema, readStoresThen, storeSchemasMatch } from './idb-data';
import { openIdbDatabase, type OpenIdbOptions } from './idb-connection';
import type { DatabaseWriteResult, RawSaveDatabase } from './types';
import { abortError } from './utils';

export function upgradeIdbDatabase(
	factory: IDBFactory,
	name: string,
	database: RawSaveDatabase,
	options: OpenIdbOptions,
): Promise<DatabaseWriteResult> {
	let upgraded = false;
	const result: DatabaseWriteResult = { previous: null, created: false };
	const opening = openIdbDatabase(factory, name, database.version, {
		signal: options.signal,
		onBlocked: options.onBlocked,
		onUpgrade: (upgradeDatabase, transaction, oldVersion, fail) => {
			upgraded = true;
			result.created = oldVersion === 0;
			const applySchema = (captured: RawSaveDatabase['stores']) => {
				try {
					if (oldVersion > 0) {
						result.previous = { name, version: oldVersion, stores: captured };
					}
					for (const storeName of Array.from(upgradeDatabase.objectStoreNames)) {
						upgradeDatabase.deleteObjectStore(storeName);
					}
					for (const store of database.stores) createStoreSchema(upgradeDatabase, store);
					addIdbRecords(transaction, database);
				} catch (error) {
					fail(error);
				}
			};
			const existingStoreNames = Array.from(upgradeDatabase.objectStoreNames);
			if (oldVersion === 0 || existingStoreNames.length === 0) {
				applySchema([]);
				return;
			}
			readStoresThen(
				transaction,
				existingStoreNames,
				(stores) => applySchema(stores),
				(error) => fail(error),
			);
		},
	});
	return opening.then((db) => {
		db.close();
		if (!upgraded) {
			return replaceIdbDatabaseData(factory, name, database, options);
		}
		return result;
	});
}

export function replaceIdbDatabaseData(
	factory: IDBFactory,
	name: string,
	database: RawSaveDatabase,
	options: OpenIdbOptions,
): Promise<DatabaseWriteResult> {
	return openIdbDatabase(factory, name, undefined, {
		signal: options.signal,
		onBlocked: options.onBlocked,
	}).then(
		(db) =>
			new Promise<DatabaseWriteResult>((resolve, reject) => {
				if (db.version !== database.version) {
					db.close();
					reject(
						new Error(
							`Database "${database.name}" changed version while it was being restored; it cannot be restored safely.`,
						),
					);
					return;
				}
				const storeNames = Array.from(db.objectStoreNames);
				if (storeNames.length === 0) {
					const previous: RawSaveDatabase = { name, version: db.version, stores: [] };
					db.close();
					if (database.stores.length !== 0) {
						reject(
							new Error(
								`Database "${database.name}" has a different structure than the backup; it cannot be restored without deleting it.`,
							),
						);
						return;
					}
					resolve({ previous, created: false });
					return;
				}
				let transaction: IDBTransaction;
				try {
					transaction = db.transaction(storeNames, 'readwrite');
				} catch (error) {
					db.close();
					reject(error);
					return;
				}
				let finished = false;
				let captured: RawSaveDatabase['stores'] = [];
				const abortTransaction = () => {
					try {
						transaction.abort();
					} catch {}
				};
				const fail = (error: unknown) => {
					if (finished) return;
					finished = true;
					options.signal?.removeEventListener('abort', abortTransaction);
					abortTransaction();
					reject(error);
				};
				transaction.oncomplete = () => {
					options.signal?.removeEventListener('abort', abortTransaction);
					db.close();
					resolve({
						previous: { name, version: database.version, stores: captured },
						created: false,
					});
				};
				transaction.onerror = () => {
					options.signal?.removeEventListener('abort', abortTransaction);
					db.close();
					reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
				};
				transaction.onabort = () => {
					options.signal?.removeEventListener('abort', abortTransaction);
					db.close();
					reject(transaction.error ?? new Error('IndexedDB transaction aborted.'));
				};
				if (options.signal) {
					if (options.signal.aborted) {
						fail(abortError());
						return;
					}
					options.signal.addEventListener('abort', abortTransaction, { once: true });
				}
				readStoresThen(
					transaction,
					storeNames,
					(stores) => {
						if (finished) return;
						captured = stores;
						try {
							if (!storeSchemasMatch(captured, database.stores)) {
								throw new Error(
									`Database "${database.name}" has a different structure than the backup; it cannot be restored without deleting it.`,
								);
							}
							for (const store of database.stores) {
								const objectStore = transaction.objectStore(store.name);
								objectStore.clear();
								for (const record of store.records) {
									if (store.keyPath === null)
										objectStore.add(record.value, record.key);
									else objectStore.add(record.value);
								}
							}
						} catch (error) {
							fail(error);
						}
					},
					(error) => fail(error),
				);
			}),
	);
}
