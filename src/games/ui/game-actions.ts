import { copyText } from '../../shared/clipboard';
import { showContextMenu, type ContextMenuEntry } from '../../shared/context-menu';
import { collectionCategoryPrefix, type GameCard } from '../card';
import {
	openCollectionsDialog,
	openDeleteCollectionDialog,
	openNewCollectionDialog,
	openRenameCollectionDialog,
} from '../games-dialogs';
import {
	clearGamePlaytime,
	getPlaytimeSeconds,
	hiddenGameFor,
	hideGame,
	isGameFavorite,
	normalizePreferenceUrl,
	readCollections,
	recordRecentGame,
	setGameInCollection,
	toggleGameFavorite,
	toggleGameInCollection,
	unhideGame,
} from '../preferences';
import { isHttpUrl, notify } from '../../shared/utils';
import { collectionCategoryId } from './filtering';
import type { GamesState } from './state';

export function createGameActions(
	state: GamesState,
	{
		syncPreferenceState,
		onLaunch,
		onNewTab,
		isPrivate,
	}: {
		syncPreferenceState: () => void;
		onLaunch: (game: GameCard) => void;
		onNewTab?: (url: string) => void;
		isPrivate: () => boolean;
	},
) {
	function launch(game: GameCard) {
		if (!isPrivate()) recordRecentGame(game);
		syncPreferenceState();
		onLaunch(game);
	}

	function syncPreferencesOption() {
		return { syncPreferences: syncPreferenceState };
	}

	function openNewCollection(game?: GameCard) {
		if (!state.panel) return;
		openNewCollectionDialog(state.panel, { game, ...syncPreferencesOption() });
	}

	function openCollections() {
		if (!state.panel) return;
		openCollectionsDialog(state.panel, syncPreferencesOption());
	}

	function openGameMenu(game: GameCard, control: HTMLElement, event: MouseEvent) {
		const entries: ContextMenuEntry[] = [
			{ label: 'Play game', icon: 'gamepad', action: () => launch(game) },
			{
				label: isGameFavorite(game.url) ? 'Remove from favorites' : 'Add to favorites',
				icon: 'heart',
				action: () => {
					toggleGameFavorite(game.url);
					syncPreferenceState();
				},
			},
			'separator',
		];
		const hiddenEntry = hiddenGameFor(game.url, state.hiddenGames);
		if (hiddenEntry) {
			entries.push({
				label: 'Restore game',
				icon: 'restore',
				action: () => {
					if (unhideGame(game.url)) {
						notify('Game restored');
						syncPreferenceState();
					}
				},
			});
		} else {
			entries.push(
				{
					label: 'New collection...',
					icon: 'plus',
					action: () => openNewCollection(game),
				},
				{
					label: 'Manage collections...',
					icon: 'folder',
					action: () => openCollections(),
				},
			);
			const normalizedUrl = normalizePreferenceUrl(game.url);
			for (const collection of readCollections()) {
				const included =
					normalizedUrl !== undefined && collection.games.includes(normalizedUrl);
				entries.push({
					label: included
						? `Remove from ${collection.name}`
						: `Add to ${collection.name}`,
					icon: included ? 'check' : 'plus',
					action: () => {
						if (included) setGameInCollection(collection.id, game.url, false);
						else toggleGameInCollection(collection.id, game.url);
						syncPreferenceState();
					},
				});
			}
			entries.push(
				{
					label: 'Report as broken',
					icon: 'flag',
					action: () => {
						hideGame(game, 'broken');
						notify('Marked as broken');
						syncPreferenceState();
					},
				},
				{
					label: 'Hide game',
					icon: 'x',
					action: () => {
						hideGame(game, 'hidden');
						notify('Game hidden');
						syncPreferenceState();
					},
				},
			);
		}
		if (getPlaytimeSeconds(state.playtime, game.url) > 0) {
			entries.push({
				label: 'Clear playtime',
				icon: 'clock',
				action: () => {
					clearGamePlaytime(game.url);
					syncPreferenceState();
				},
			});
		}
		entries.push('separator');
		if (isHttpUrl(game.url)) {
			const href = new URL(game.url).href;
			if (onNewTab) {
				entries.push({
					label: 'Open in new tab',
					icon: 'external',
					action: () => {
						if (!isPrivate()) recordRecentGame(game);
						syncPreferenceState();
						onNewTab(href);
					},
				});
			}
			entries.push({
				label: 'Copy game link',
				icon: 'copy',
				action: () => void copyText(href, 'Game link copied'),
			});
		}
		showContextMenu(control, event, entries);
	}

	function openCategoryMenu(id: string, control: HTMLElement, event: MouseEvent) {
		if (!id.startsWith(collectionCategoryPrefix)) return;
		const collection = readCollections().find((item) => collectionCategoryId(item.id) === id);
		if (!collection) return;
		showContextMenu(control, event, [
			{
				label: 'Rename collection',
				icon: 'pencil',
				action: () => {
					if (state.panel)
						openRenameCollectionDialog(
							state.panel,
							collection,
							syncPreferencesOption(),
						);
				},
			},
			{
				label: 'Delete collection',
				icon: 'trash',
				action: () => {
					if (state.panel)
						openDeleteCollectionDialog(
							state.panel,
							collection,
							syncPreferencesOption(),
						);
				},
			},
		]);
	}

	return { launch, openCollections, openGameMenu, openCategoryMenu };
}
