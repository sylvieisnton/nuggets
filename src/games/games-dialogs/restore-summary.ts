import type { GameSavesFile } from '../saves/types';

export function describeRestoreSite(site: GameSavesFile['sites'][number]): string {
	const lines = [site.origin];
	const keyNames = Object.keys(site.localStorage);
	if (keyNames.length === 0) {
		lines.push('  local storage: clears all saved local storage for this site');
	} else {
		const shown = keyNames.slice(0, 12).join(', ');
		const more = keyNames.length > 12 ? ', ...' : '';
		lines.push(
			`  local storage: replaces all saved local storage with ${keyNames.length} ${keyNames.length === 1 ? 'key' : 'keys'} (${shown}${more})`,
		);
	}
	if (site.databases.length === 0) {
		lines.push('  databases: none in this file (existing databases are kept)');
	}
	for (const database of site.databases) {
		const stores = database.stores.length;
		const records = database.stores.reduce((total, store) => total + store.records.length, 0);
		lines.push(
			`  database "${database.name}" (version ${database.version}): replaces the whole database (${stores} ${stores === 1 ? 'store' : 'stores'}, ${records} ${records === 1 ? 'record' : 'records'})`,
		);
		if (database.stores.some((store) => store.autoIncrement)) {
			lines.push(
				'  note: auto-increment key counters will be rebuilt from the restored records and may differ from before',
			);
		}
	}
	return lines.join('\n');
}
