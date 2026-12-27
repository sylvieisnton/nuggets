import { decodeSaveValue } from './decode';
import {
	idbKeySignature,
	indexKeySignatures,
	inlineKeyValue,
	isValidIdbKey,
	validateKeyPath,
	validateName,
} from './keys';
import { normalizeSiteOrigin } from './names';
import {
	maxDatabasesPerSite,
	maxIndexesPerStore,
	maxLocalStorageEntriesPerSite,
	maxRecordsPerStore,
	maxSavesFileBytes,
	maxSaveKeyLength,
	maxSaveSites,
	maxStoresPerDatabase,
	savesFileFormat,
	savesFileVersion,
	type EncodedSaveValue,
	type GameSavesFile,
	type SaveDatabaseFile,
	type SaveIndexFile,
	type SaveSiteFile,
	type SaveStoreFile,
	type SaveStoreRecordFile,
} from './types';
import { defineOwn, textByteLength } from './utils';
import { isRecord } from '../../shared/utils';

function requireArray(value: unknown, field: string, max: number, noun: string): unknown[] {
	if (!Array.isArray(value)) throw new Error(`Save file field "${field}" must be an array.`);
	if (value.length > max) throw new Error(`Save file contains too many ${noun}.`);
	return value;
}

function requireFields(raw: Record<string, unknown>, owner: string, fields: string[]): void {
	for (const field of fields) {
		if (raw[field] === undefined) {
			throw new Error(`Save file ${owner} must include "${field}".`);
		}
	}
}

function claimName(names: Set<string>, name: string, noun: string): void {
	if (names.has(name)) throw new Error(`Save file contains duplicate ${noun} "${name}".`);
	names.add(name);
}

function validateLocalStorage(input: unknown): Record<string, string> {
	if (!isRecord(input)) throw new Error('Save file field "localStorage" must be an object.');
	const keys = Object.keys(input);
	if (keys.length > maxLocalStorageEntriesPerSite) {
		throw new Error('Save file contains too many local storage entries.');
	}
	const result: Record<string, string> = {};
	for (const key of keys) {
		if (key.length > maxSaveKeyLength) {
			throw new Error('Save file contains an invalid local storage key.');
		}
		const value = input[key];
		if (typeof value !== 'string') {
			throw new Error('Save file contains an invalid local storage value.');
		}
		defineOwn(result, key, value);
	}
	return result;
}

function validateIndexes(input: unknown): SaveIndexFile[] {
	if (input === undefined) return [];
	const list = requireArray(input, 'indexes', maxIndexesPerStore, 'indexes');
	const names = new Set<string>();
	const indexes: SaveIndexFile[] = [];
	for (const raw of list) {
		if (!isRecord(raw)) throw new Error('Save file contains an invalid index.');
		const name = validateName(raw.name, 'index');
		claimName(names, name, 'index');
		const keyPath = validateKeyPath(raw.keyPath, false) as string | string[];
		const unique = raw.unique ?? false;
		const multiEntry = raw.multiEntry ?? false;
		if (typeof unique !== 'boolean' || typeof multiEntry !== 'boolean') {
			throw new Error('Save file contains an invalid index.');
		}
		if (multiEntry && Array.isArray(keyPath)) {
			throw new Error('Save file contains an invalid multi-entry index.');
		}
		indexes.push({ name, keyPath, unique, multiEntry });
	}
	return indexes;
}

function validateRecords(
	input: unknown,
	keyPath: string | string[] | null,
	storeName: string,
	indexes: SaveIndexFile[],
): SaveStoreRecordFile[] {
	const list = requireArray(input, 'records', maxRecordsPerStore, 'records');
	const records: SaveStoreRecordFile[] = [];
	const keys = new Set<string>();
	const values: unknown[] = [];
	for (const record of list) {
		if (!isRecord(record) || !Object.hasOwn(record, 'key') || !Object.hasOwn(record, 'value')) {
			throw new Error('Save file contains an invalid record.');
		}
		const key = decodeSaveValue(record.key as EncodedSaveValue);
		if (!isValidIdbKey(key)) throw new Error('Save file contains an invalid database key.');
		const keySignature = idbKeySignature(key);
		if (keys.has(keySignature)) {
			throw new Error('Save file contains duplicate database keys.');
		}
		keys.add(keySignature);
		const value = decodeSaveValue(record.value as EncodedSaveValue);
		if (keyPath !== null && idbKeySignature(inlineKeyValue(value, keyPath)) !== keySignature) {
			throw new Error(
				`Save file record key does not match the inline key for object store "${storeName}".`,
			);
		}
		values.push(value);
		records.push({
			key: record.key as EncodedSaveValue,
			value: record.value as EncodedSaveValue,
		});
	}
	for (const index of indexes) {
		if (index.unique) checkUniqueIndex(values, index);
	}
	return records;
}

function checkUniqueIndex(values: unknown[], index: SaveIndexFile): void {
	const seen = new Set<string>();
	for (const value of values) {
		for (const signature of indexKeySignatures(value, index)) {
			if (seen.has(signature)) {
				throw new Error(
					`Save file contains duplicate values for unique index "${index.name}".`,
				);
			}
			seen.add(signature);
		}
	}
}

function validateStores(input: unknown): SaveStoreFile[] {
	const list = requireArray(input, 'stores', maxStoresPerDatabase, 'object stores');
	const names = new Set<string>();
	const stores: SaveStoreFile[] = [];
	for (const raw of list) {
		if (!isRecord(raw)) throw new Error('Save file contains an invalid object store.');
		const name = validateName(raw.name, 'object store');
		claimName(names, name, 'object store');
		requireFields(raw, `object store "${name}"`, [
			'keyPath',
			'autoIncrement',
			'indexes',
			'records',
		]);
		const keyPath = validateKeyPath(raw.keyPath, true);
		const autoIncrement = raw.autoIncrement;
		if (typeof autoIncrement !== 'boolean' || (Array.isArray(keyPath) && autoIncrement)) {
			throw new Error('Save file contains an invalid object store.');
		}
		const indexes = validateIndexes(raw.indexes);
		const records = validateRecords(raw.records, keyPath, name, indexes);
		stores.push({ name, keyPath, autoIncrement, indexes, records });
	}
	return stores;
}

function validateDatabases(input: unknown): SaveDatabaseFile[] {
	const list = requireArray(input, 'databases', maxDatabasesPerSite, 'databases');
	const names = new Set<string>();
	const databases: SaveDatabaseFile[] = [];
	for (const raw of list) {
		if (!isRecord(raw)) throw new Error('Save file contains an invalid database.');
		const name = validateName(raw.name, 'database');
		claimName(names, name, 'database');
		const version = raw.version;
		if (
			typeof version !== 'number' ||
			!Number.isInteger(version) ||
			version < 1 ||
			version > Number.MAX_SAFE_INTEGER
		) {
			throw new Error('Save file contains an invalid database version.');
		}
		requireFields(raw, `database "${name}"`, ['stores']);
		databases.push({ name, version, stores: validateStores(raw.stores) });
	}
	return databases;
}

export function validateSavesFile(input: unknown): GameSavesFile {
	if (!isRecord(input)) throw new Error('Save file must be a JSON object.');
	if (input.format !== savesFileFormat) {
		throw new Error('File is not a Nuggets game save backup.');
	}
	const version = input.version;
	if (
		typeof version !== 'number' ||
		!Number.isInteger(version) ||
		version < 1 ||
		version > savesFileVersion
	) {
		throw new Error(`Unsupported save file version: ${String(version)}.`);
	}
	const rawSites = requireArray(input.sites, 'sites', maxSaveSites, 'sites');
	const origins = new Set<string>();
	const sites: SaveSiteFile[] = [];
	for (const rawSite of rawSites) {
		if (!isRecord(rawSite)) throw new Error('Save file contains an invalid site.');
		const origin = normalizeSiteOrigin(rawSite.origin);
		if (!origin) throw new Error('Save file contains an invalid site origin.');
		claimName(origins, origin, 'site');
		requireFields(rawSite, `site "${origin}"`, ['localStorage', 'databases']);
		sites.push({
			origin,
			localStorage: validateLocalStorage(rawSite.localStorage),
			databases: validateDatabases(rawSite.databases),
		});
	}
	return {
		format: savesFileFormat,
		version: savesFileVersion,
		exportedAt:
			typeof input.exportedAt === 'string' ? input.exportedAt : new Date().toISOString(),
		sites,
	};
}

export function parseSavesFile(text: string): GameSavesFile {
	if (text.length > maxSavesFileBytes) throw new Error('Save file is too large.');
	if (textByteLength(text) > maxSavesFileBytes) throw new Error('Save file is too large.');
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error('Save file is not valid JSON.');
	}
	return validateSavesFile(parsed);
}
