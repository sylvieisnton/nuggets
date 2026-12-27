import { defaultSaveEnvironment } from './browser-idb';
import { decodeSaveValue } from './decode';
import { rawDatabasesEqual } from './equality';
import {
	namespacedDatabaseName,
	namespacedLocalStorageKey,
	normalizeOriginList,
	splitNamespacedName,
} from './names';
import type {
	GameSavesFile,
	RawSaveDatabase,
	RestoredSaveCounts,
	RestoreGameSavesOptions,
	SaveEnvironment,
} from './types';
import { abortError, readStorageEntries } from './utils';
import { validateSavesFile } from './validate';
import { errorMessage } from '../../shared/utils';
import { copyStoreSchema } from './store-schema';

let restoreInProgress = false;

interface AppliedDatabase {
	fullName: string;
	written: RawSaveDatabase;
	previous: RawSaveDatabase | null;
	createdByRestore: boolean;
}

interface StorageUndo {
	key: string;
	previous: string | null;
}

export async function restoreGameSaves(
	file: GameSavesFile,
	options: RestoreGameSavesOptions = {},
): Promise<RestoredSaveCounts> {
	if (restoreInProgress) throw new Error('Another game save restore is already in progress.');
	const validated = validateSavesFile(file);
	restoreInProgress = true;
	try {
		return await restoreValidatedGameSaves(validated, options);
	} finally {
		restoreInProgress = false;
	}
}

async function restoreValidatedGameSaves(
	validated: GameSavesFile,
	options: RestoreGameSavesOptions,
): Promise<RestoredSaveCounts> {
	const environment = options.environment ?? defaultSaveEnvironment();
	const signal = options.signal;
	if (signal?.aborted) throw abortError();
	const allowedOrigins =
		options.origins === undefined ? undefined : new Set(normalizeOriginList(options.origins));
	const sites = validated.sites.filter(
		(site) => allowedOrigins === undefined || allowedOrigins.has(site.origin),
	);

	const plans = sites.map((site) => {
		const localEntries = Object.keys(site.localStorage).map(
			(key) => [namespacedLocalStorageKey(site.origin, key), site.localStorage[key]] as const,
		);
		const databases = site.databases.map((database) => {
			const fullName = namespacedDatabaseName(site.origin, database.name);
			const stores = database.stores.map((store) => ({
				...copyStoreSchema(store),
				records: store.records.map((record) => ({
					key: decodeSaveValue(record.key) as IDBValidKey,
					value: decodeSaveValue(record.value),
				})),
			}));
			return {
				fullName,
				database: { name: fullName, version: database.version, stores },
			};
		});
		return { origin: site.origin, localEntries, databases };
	});

	const counts: RestoredSaveCounts = {
		sites: plans.length,
		localStorageKeys: 0,
		databases: 0,
		records: 0,
	};

	const appliedDatabases: AppliedDatabase[] = [];
	const storageUndo: StorageUndo[] = [];
	const writeStorage = (key: string, value: string | null): void => {
		const previous = environment.localStorage.getItem(key);
		if (value === null) environment.localStorage.removeItem(key);
		else environment.localStorage.setItem(key, value);
		storageUndo.push({ key, previous });
	};

	try {
		for (const plan of plans) {
			for (const { fullName, database } of plan.databases) {
				if (signal?.aborted) throw abortError();
				let legacyPrevious: RawSaveDatabase | null = null;
				if (environment.indexedDB.atomicWrites !== true) {
					const existing = new Set(
						(await environment.indexedDB.listDatabases()).map((item) => item.name),
					);
					if (existing.has(fullName)) {
						legacyPrevious = await environment.indexedDB.readDatabase(fullName);
					}
				}
				const outcome = await environment.indexedDB.writeDatabase(fullName, database, {
					signal,
					onBlocked: options.onBlocked,
				});
				if (outcome && typeof outcome === 'object') {
					appliedDatabases.push({
						fullName,
						written: database,
						previous: outcome.previous,
						createdByRestore: outcome.created,
					});
				} else {
					appliedDatabases.push({
						fullName,
						written: database,
						previous: legacyPrevious,
						createdByRestore: legacyPrevious === null,
					});
				}
				counts.databases++;
				for (const store of database.stores) counts.records += store.records.length;
			}
		}
		for (const plan of plans) {
			if (signal?.aborted) throw abortError();
			const existingKeys: string[] = [];
			for (const { key } of readStorageEntries(environment.localStorage)) {
				if (splitNamespacedName(key)?.origin === plan.origin) existingKeys.push(key);
			}
			for (const key of existingKeys) writeStorage(key, null);
			for (const [key, value] of plan.localEntries) {
				writeStorage(key, value);
				counts.localStorageKeys++;
			}
		}
	} catch (error) {
		const storageErrors = rollbackStorage(environment, storageUndo);
		const databases = await rollbackDatabases(environment, appliedDatabases, options);
		const rollbackErrors = [...storageErrors, ...databases.errors];
		const rollbackNotes = databases.notes;
		if (rollbackErrors.length > 0) {
			throw new Error(
				`Restore failed (${errorMessage(error)}) and rollback failed: ${rollbackErrors.join('; ')}${rollbackNotes.length ? ` ${rollbackNotes.join(' ')}` : ''}`,
				{ cause: error },
			);
		}
		if (rollbackNotes.length > 0) {
			throw new Error(`Restore failed (${errorMessage(error)}). ${rollbackNotes.join(' ')}`, {
				cause: error,
			});
		}
		throw error;
	}
	return counts;
}

function rollbackStorage(environment: SaveEnvironment, undo: StorageUndo[]): string[] {
	const errors: string[] = [];
	const attempt = (key: string, write: () => void): void => {
		try {
			write();
		} catch (error) {
			errors.push(`localStorage["${key}"]: ${errorMessage(error)}`);
		}
	};
	const newestFirst = [...undo].reverse();
	for (const { key } of newestFirst) {
		attempt(key, () => environment.localStorage.removeItem(key));
	}
	for (const { key, previous } of newestFirst) {
		if (previous !== null) {
			attempt(key, () => environment.localStorage.setItem(key, previous));
		}
	}
	return errors;
}

async function rollbackDatabases(
	environment: SaveEnvironment,
	applied: AppliedDatabase[],
	options: RestoreGameSavesOptions,
): Promise<{ errors: string[]; notes: string[] }> {
	const errors: string[] = [];
	const notes: string[] = [];
	const onBlocked = () => {
		options.onBlocked?.();
		options.onRollbackBlocked?.();
	};
	for (let index = applied.length - 1; index >= 0; index--) {
		const entry = applied[index];
		try {
			const current = await environment.indexedDB.readDatabase(entry.fullName);
			if (!(await rawDatabasesEqual(current, entry.written))) {
				notes.push(
					`Database "${entry.fullName}" was changed after the restore wrote it, so it was left as it is instead of being rolled back.`,
				);
				continue;
			}
		} catch (checkError) {
			notes.push(
				`Database "${entry.fullName}" could not be checked before rollback (${errorMessage(checkError)}), so it was left as it is.`,
			);
			continue;
		}
		try {
			if (entry.previous === null) {
				if (entry.createdByRestore && environment.indexedDB.deleteDatabase) {
					await environment.indexedDB.deleteDatabase(entry.fullName, {
						onBlocked,
					});
				}
			} else {
				await environment.indexedDB.writeDatabase(entry.fullName, entry.previous, {
					allowRecreate: true,
					onBlocked,
				});
			}
		} catch (rollbackError) {
			errors.push(`database "${entry.fullName}": ${errorMessage(rollbackError)}`);
		}
	}
	return { errors, notes };
}
