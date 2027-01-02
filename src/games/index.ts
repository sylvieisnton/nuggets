import { ImportedGames, generateGameId } from './importers';
import type { CatalogFetch, GameEntry, ImportResult } from './types';

export { generateGameId };

export class GamesCatalog {
	private readonly importer: ImportedGames;
	private importedGames: Promise<ImportResult> | undefined;

	constructor(fetch: CatalogFetch) {
		this.importer = new ImportedGames(fetch);
	}

	async fetchAllImportedGamesList(): Promise<ImportResult> {
		this.importedGames ??= this.importer
			.loadCatalogEntries()
			.then(({ games, complete }) => ({
				games: games.sort((a, b) => a.name.localeCompare(b.name)),
				complete,
			}))
			.catch((error: unknown) => {
				this.importedGames = undefined;
				throw error;
			});
		return this.importedGames;
	}

	async fetchImportedGamesList(existingIds: Set<string>): Promise<ImportResult> {
		const { games, complete } = await this.fetchAllImportedGamesList();
		return { games: games.filter((game) => !existingIds.has(game.id)), complete };
	}

	async loadCatalogEntries(): Promise<GameEntry[]> {
		return (await this.fetchAllImportedGamesList()).games;
	}
}
