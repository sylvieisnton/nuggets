import type { typedArrayConstructors } from './binary';

export const savesFileFormat = 'nuggets-game-saves';
export const savesFileVersion = 1;
export const savesFilename = 'nuggets-game-saves.json';

export const maxSavesFileBytes = 25 * 1024 * 1024;
export const maxSaveSites = 100;
export const maxLocalStorageEntriesPerSite = 2000;
export const maxDatabasesPerSite = 50;
export const maxStoresPerDatabase = 100;
export const maxIndexesPerStore = 100;
export const maxRecordsPerStore = 100000;
export const maxSaveValueDepth = 64;
export const maxSaveValueBytes = 16 * 1024 * 1024;
export const maxSaveValueEntries = 100000;
export const maxSaveKeyLength = 1024;
export const maxSaveNameLength = 512;
export const maxSaveObjectKeyLength = 10000;

export type TypedArrayKind = keyof typeof typedArrayConstructors;

export type EncodedSaveValue =
	| null
	| boolean
	| number
	| string
	| { $type: 'undefined' }
	| { $type: 'number'; value: 'NaN' | 'Infinity' | '-Infinity' | '-0' }
	| { $type: 'bigint'; value: string }
	| { $type: 'date'; value: number | null }
	| { $type: 'regexp'; source: string; flags: string }
	| { $type: 'arraybuffer'; base64: string }
	| { $type: 'typedarray'; kind: TypedArrayKind; base64: string }
	| { $type: 'dataview'; base64: string }
	| { $type: 'blob'; type: string; base64: string }
	| {
			$type: 'file';
			name: string;
			lastModified: number;
			type: string;
			base64: string;
	  }
	| { $type: 'map'; entries: [EncodedSaveValue, EncodedSaveValue][] }
	| { $type: 'set'; values: EncodedSaveValue[] }
	| { $type: 'array'; items: EncodedSaveValue[] }
	| { $type: 'object'; entries: [string, EncodedSaveValue][] };

export interface SaveIndexFile {
	name: string;
	keyPath: string | string[];
	unique: boolean;
	multiEntry: boolean;
}

export interface SaveStoreRecordFile {
	key: EncodedSaveValue;
	value: EncodedSaveValue;
}

export interface SaveStoreFile {
	name: string;
	keyPath: string | string[] | null;
	autoIncrement: boolean;
	indexes: SaveIndexFile[];
	records: SaveStoreRecordFile[];
}

export interface SaveDatabaseFile {
	name: string;
	version: number;
	stores: SaveStoreFile[];
}

export interface SaveSiteFile {
	origin: string;
	localStorage: Record<string, string>;
	databases: SaveDatabaseFile[];
}

export interface GameSavesFile {
	format: typeof savesFileFormat;
	version: number;
	exportedAt: string;
	sites: SaveSiteFile[];
}

export interface SaveSiteSummary {
	origin: string;
	localStorageKeys: number;
	databases: { name: string; version: number }[];
}

export interface SaveStorage {
	readonly length: number;
	key(index: number): string | null;
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export type RawStoreRecord = { key: IDBValidKey; value: unknown };

export interface RawSaveDatabase {
	name: string;
	version: number;
	stores: {
		name: string;
		keyPath: string | string[] | null;
		autoIncrement: boolean;
		indexes: SaveIndexFile[];
		records: RawStoreRecord[];
	}[];
}

export interface WriteDatabaseOptions {
	signal?: AbortSignal;
	onBlocked?: () => void;
	allowRecreate?: boolean;
}

export interface DeleteDatabaseOptions {
	onBlocked?: () => void;
}

export interface DatabaseWriteResult {
	previous: RawSaveDatabase | null;
	created: boolean;
}

export interface SaveIndexedDBBackend {
	readonly atomicWrites?: boolean;
	listDatabases(): Promise<{ name: string; version: number }[]>;
	readDatabase(name: string): Promise<RawSaveDatabase>;
	writeDatabase(
		name: string,
		database: RawSaveDatabase,
		options?: WriteDatabaseOptions,
	): Promise<DatabaseWriteResult | void>;
	deleteDatabase?(name: string, options?: DeleteDatabaseOptions): Promise<void>;
}

export interface SaveEnvironment {
	localStorage: SaveStorage;
	indexedDB: SaveIndexedDBBackend;
}

export interface ExportGameSavesOptions {
	environment?: SaveEnvironment;
	now?: Date;
}

export interface RestoreGameSavesOptions {
	environment?: SaveEnvironment;
	origins?: readonly string[];
	signal?: AbortSignal;
	onBlocked?: () => void;
	onRollbackBlocked?: () => void;
}

export interface RestoredSaveCounts {
	sites: number;
	localStorageKeys: number;
	databases: number;
	records: number;
}
