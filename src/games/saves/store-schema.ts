import type { RawSaveDatabase, SaveStoreFile } from './types';

type StoreSchema = Omit<SaveStoreFile, 'records'>;

export function copyStoreSchema(
	store: StoreSchema | RawSaveDatabase['stores'][number],
): StoreSchema {
	return {
		name: store.name,
		keyPath: Array.isArray(store.keyPath) ? [...store.keyPath] : store.keyPath,
		autoIncrement: store.autoIncrement,
		indexes: store.indexes.map((index) => ({
			name: index.name,
			keyPath: Array.isArray(index.keyPath) ? [...index.keyPath] : index.keyPath,
			unique: index.unique,
			multiEntry: index.multiEntry,
		})),
	};
}
