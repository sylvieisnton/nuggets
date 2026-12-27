import { abortError } from './utils';

const databasesUnavailableMessage =
	'Cannot list saved game databases: indexedDB.databases() is unavailable in this browser.';

export function callIdbDatabases(factory: IDBFactory): Promise<IDBDatabaseInfo[]> {
	if (typeof factory.databases !== 'function') {
		return Promise.reject(new Error(databasesUnavailableMessage));
	}
	return factory.databases();
}

export async function listIdbDatabaseNames(factory: IDBFactory): Promise<Set<string>> {
	const databases = await callIdbDatabases(factory);
	const names = new Set<string>();
	for (const database of databases) {
		if (typeof database.name === 'string') names.add(database.name);
	}
	return names;
}

export interface OpenIdbOptions {
	signal?: AbortSignal;
	onBlocked?: () => void;
	onUpgrade?: (
		database: IDBDatabase,
		transaction: IDBTransaction,
		oldVersion: number,
		fail: (error: unknown) => void,
	) => void;
}

export function openIdbDatabase(
	factory: IDBFactory,
	name: string,
	version: number | undefined,
	options: OpenIdbOptions = {},
): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const { signal } = options;
		if (signal?.aborted) {
			reject(abortError());
			return;
		}
		let request: IDBOpenDBRequest;
		try {
			request = version === undefined ? factory.open(name) : factory.open(name, version);
		} catch (error) {
			reject(error);
			return;
		}
		let settled = false;
		let cancelled = false;
		let upgradeError: unknown;
		let upgradeTransaction: IDBTransaction | null = null;
		function onAbort(): void {
			cancelled = true;
			if (upgradeTransaction) {
				try {
					upgradeTransaction.abort();
				} catch {
					return;
				}
			}
			finishReject(upgradeError ?? abortError());
		}
		const finishReject = (error: unknown) => {
			if (settled) return;
			settled = true;
			signal?.removeEventListener('abort', onAbort);
			reject(error);
		};
		const finishResolve = (database: IDBDatabase) => {
			if (settled) {
				try {
					database.close();
				} catch {}
				return;
			}
			settled = true;
			signal?.removeEventListener('abort', onAbort);
			resolve(database);
		};
		signal?.addEventListener('abort', onAbort, { once: true });
		request.onupgradeneeded = (event) => {
			if (cancelled || signal?.aborted) {
				cancelled = true;
				upgradeError = abortError();
				try {
					request.transaction?.abort();
				} catch {}
				return;
			}
			try {
				upgradeTransaction = request.transaction;
				if (!upgradeTransaction) {
					throw new Error('IndexedDB upgrade transaction is missing.');
				}
				const transaction = upgradeTransaction;
				const failUpgrade = (error: unknown) => {
					if (!upgradeError) upgradeError = error;
					try {
						transaction.abort();
					} catch {}
				};
				options.onUpgrade?.(request.result, transaction, event.oldVersion, failUpgrade);
				transaction.onabort = () => {
					if (!upgradeError) {
						upgradeError =
							transaction.error ??
							new Error('IndexedDB upgrade transaction aborted.');
					}
				};
			} catch (error) {
				upgradeError = error;
				try {
					request.transaction?.abort();
				} catch {}
			}
		};
		request.onsuccess = () => {
			finishResolve(request.result);
		};
		request.onerror = () => {
			finishReject(
				upgradeError ?? request.error ?? new Error('Could not open IndexedDB database.'),
			);
		};
		request.onblocked = () => {
			options.onBlocked?.();
		};
	});
}

export function deleteIdbDatabase(
	factory: IDBFactory,
	name: string,
	onBlocked?: () => void,
): Promise<void> {
	return new Promise((resolve, reject) => {
		let request: IDBOpenDBRequest;
		try {
			request = factory.deleteDatabase(name);
		} catch (error) {
			reject(error);
			return;
		}
		request.onsuccess = () => resolve();
		request.onerror = () =>
			reject(request.error ?? new Error('Could not delete IndexedDB database.'));
		request.onblocked = () => onBlocked?.();
	});
}
