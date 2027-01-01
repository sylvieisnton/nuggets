import {
	IDBCursor,
	IDBCursorWithValue,
	IDBDatabase,
	IDBFactory,
	IDBIndex,
	IDBKeyRange,
	IDBObjectStore,
	IDBOpenDBRequest,
	IDBRequest,
	IDBTransaction,
	IDBVersionChangeEvent,
} from 'fake-indexeddb';
import { define } from './bridge';

export function installDatabase(): void {
	const database = new IDBFactory();
	for (const [name, value] of Object.entries({
		indexedDB: database,
		IDBCursor,
		IDBCursorWithValue,
		IDBDatabase,
		IDBFactory,
		IDBIndex,
		IDBKeyRange,
		IDBObjectStore,
		IDBOpenDBRequest,
		IDBRequest,
		IDBTransaction,
		IDBVersionChangeEvent,
	})) {
		define(window, name, { writable: true, value });
	}
}
