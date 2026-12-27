import type { sourceRegistry } from './importers';

export type CatalogFetch = (input: string, init?: RequestInit) => Promise<string>;

export type GameMetadata = {
	name: string;
	url: string;
	image?: string;
	tags?: string[];
	engine?: string;
	description?: string | null;
};

export type GameEntry = GameMetadata & { id: string };
export type ImportedSource = (typeof sourceRegistry)[number]['id'];
export type ImportedGame = GameEntry & { tags: string[]; source: ImportedSource; image: string };
export type CompactGame = Pick<ImportedGame, 'id' | 'name' | 'url' | 'tags' | 'source' | 'image'>;

export type ImportResult<Game extends CompactGame = ImportedGame> = {
	games: Game[];
	complete: boolean;
};
export type WorkerReply = ImportResult<CompactGame> | { error: string };

export function readTags(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((tag): tag is string => typeof tag === 'string')
		: [];
}

export function isPlaceholderGameName(name: string): boolean {
	return /^\s*\[!\]/i.test(name);
}
