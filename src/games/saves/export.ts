import { defaultSaveEnvironment } from './browser-idb';
import { encodeSaveValue } from './encode';
import { normalizeOriginList, splitNamespacedName } from './names';
import {
	maxRecordsPerStore,
	maxSavesFileBytes,
	maxStoresPerDatabase,
	savesFileFormat,
	savesFileVersion,
	savesFilename,
	type ExportGameSavesOptions,
	type GameSavesFile,
	type SaveDatabaseFile,
	type SaveEnvironment,
	type SaveSiteFile,
	type SaveSiteSummary,
	type SaveStoreFile,
	type SaveStoreRecordFile,
} from './types';
import { defineOwn, readStorageEntries, textByteLength } from './utils';
import { validateSavesFile } from './validate';
import { errorMessage, downloadFile } from '../../shared/utils';
import { copyStoreSchema } from './store-schema';

export async function listSaveSites(
	environment: SaveEnvironment = defaultSaveEnvironment(),
): Promise<SaveSiteSummary[]> {
	const summaries = new Map<string, SaveSiteSummary>();
	const ensure = (origin: string): SaveSiteSummary => {
		let summary = summaries.get(origin);
		if (!summary) {
			summary = { origin, localStorageKeys: 0, databases: [] };
			summaries.set(origin, summary);
		}
		return summary;
	};
	for (const { key } of readStorageEntries(environment.localStorage)) {
		const split = splitNamespacedName(key);
		if (!split) continue;
		ensure(split.origin).localStorageKeys++;
	}
	const databases = await environment.indexedDB.listDatabases();
	for (const database of databases) {
		const split = splitNamespacedName(database.name);
		if (!split) continue;
		if (database.version < 1) continue;
		ensure(split.origin).databases.push({ name: split.name, version: database.version });
	}
	for (const summary of summaries.values()) {
		summary.databases.sort((a, b) => a.name.localeCompare(b.name));
	}
	return [...summaries.values()].sort((a, b) => a.origin.localeCompare(b.origin));
}

export async function exportGameSaves(
	origins?: readonly string[],
	options: ExportGameSavesOptions = {},
): Promise<GameSavesFile> {
	const environment = options.environment ?? defaultSaveEnvironment();
	const selected = origins === undefined ? undefined : normalizeOriginList(origins);
	const selectedSet = selected ? new Set(selected) : undefined;

	const localByOrigin = new Map<string, [string, string][]>();
	for (const { key, value } of readStorageEntries(environment.localStorage)) {
		const split = splitNamespacedName(key);
		if (!split) continue;
		if (selectedSet && !selectedSet.has(split.origin)) continue;
		const entries = localByOrigin.get(split.origin) ?? [];
		entries.push([split.name, value]);
		localByOrigin.set(split.origin, entries);
	}

	const dbByOrigin = new Map<string, { name: string; version: number }[]>();
	for (const database of await environment.indexedDB.listDatabases()) {
		const split = splitNamespacedName(database.name);
		if (!split) continue;
		if (selectedSet && !selectedSet.has(split.origin)) continue;
		if (database.version < 1) continue;
		const list = dbByOrigin.get(split.origin) ?? [];
		list.push({ name: split.name, version: database.version });
		dbByOrigin.set(split.origin, list);
	}

	const allOrigins = new Set([...localByOrigin.keys(), ...dbByOrigin.keys()]);
	const orderedOrigins =
		selected === undefined
			? [...allOrigins].sort((a, b) => a.localeCompare(b))
			: selected.filter((origin) => allOrigins.has(origin));

	const sites: SaveSiteFile[] = [];
	for (const origin of orderedOrigins) {
		const localStorage: Record<string, string> = {};
		const localEntries = (localByOrigin.get(origin) ?? []).sort((a, b) =>
			a[0].localeCompare(b[0]),
		);
		for (const [key, value] of localEntries) defineOwn(localStorage, key, value);

		const databases: SaveDatabaseFile[] = [];
		const databaseInfos = (dbByOrigin.get(origin) ?? []).sort((a, b) =>
			a.name.localeCompare(b.name),
		);
		for (const info of databaseInfos) {
			const fullName = `${origin}@${info.name}`;
			const raw = await environment.indexedDB.readDatabase(fullName);
			if (raw.version < 1) throw new Error(`Database "${info.name}" has an invalid version.`);
			const stores: SaveStoreFile[] = [];
			if (raw.stores.length > maxStoresPerDatabase) {
				throw new Error(`Database "${info.name}" has too many object stores.`);
			}
			for (const store of raw.stores) {
				if (store.records.length > maxRecordsPerStore) {
					throw new Error(`Object store "${store.name}" has too many records.`);
				}
				const records: SaveStoreRecordFile[] = [];
				for (const record of store.records) {
					records.push({
						key: await encodeSaveValue(record.key),
						value: await encodeSaveValue(record.value),
					});
				}
				stores.push({
					...copyStoreSchema(store),
					records,
				});
			}
			databases.push({ name: info.name, version: raw.version, stores });
		}
		sites.push({ origin, localStorage, databases });
	}

	const file: GameSavesFile = {
		format: savesFileFormat,
		version: savesFileVersion,
		exportedAt: (options.now ?? new Date()).toISOString(),
		sites,
	};
	let validated: GameSavesFile;
	try {
		validated = validateSavesFile(file);
	} catch (error) {
		throw new Error(`Could not back up game saves: ${errorMessage(error)}`, { cause: error });
	}
	serializeGameSaves(validated);
	return validated;
}

function serializeGameSaves(file: GameSavesFile): string {
	const text = JSON.stringify(file, null, 2);
	if (textByteLength(text) > maxSavesFileBytes) {
		throw new Error('Game save backup is too large.');
	}
	return text;
}

export function downloadGameSaves(file: GameSavesFile, filename = savesFilename): void {
	downloadFile(serializeGameSaves(file), filename, 'application/json');
}
