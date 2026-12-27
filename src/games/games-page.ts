import { dedupeGames } from './importers';
import { gamesCacheKey, loadImportedGames, loadSearchOnlyGames, resetGamesLoader } from './loader';
import { createGamesPlayer } from './player';
import { createGamesUI, type GameCard, type GamesViewState } from './ui';
import { storage } from '../shared/storage';
import { activeTabIsPrivate } from '../tabs/private';
import './_games-extra-cards.scss';
import './_games-extra-collections.scss';

type GameLaunchRequest = {
	id?: string;
	title: string;
	url: string;
	image?: string;
	source?: string;
	tags?: readonly string[];
	private?: boolean;
};

type GamesView = {
	ui: ReturnType<typeof createGamesUI>;
	player: ReturnType<typeof createGamesPlayer>;
	dispose: () => void;
	isPrivate: () => boolean;
};

const views = new WeakMap<HTMLElement, GamesView>();

let pendingGameLaunch: GameLaunchRequest | undefined;

function launchCard(request: GameLaunchRequest): GameCard {
	let hostLabel = '';
	try {
		hostLabel = new URL(request.url).hostname;
	} catch {}
	return {
		id: request.id ?? request.url,
		title: request.title,
		image: request.image ?? '',
		url: request.url,
		tags: [...(request.tags ?? [])],
		source: request.source ?? '',
		providerLabel: request.source ?? '',
		hostLabel,
		searchValue: `${request.title} ${request.source ?? ''}`.trim().toLowerCase(),
	};
}

export function queueGameLaunch(request: GameLaunchRequest): void {
	pendingGameLaunch = { ...request };
}

export function playGameInView(results: HTMLElement, request: GameLaunchRequest): boolean {
	const view = views.get(results);
	if (!view) return false;
	if ((request.private === true) !== view.isPrivate()) return false;
	view.player.play(launchCard(request));
	return true;
}

export function playPendingGameLaunch(results: HTMLElement): boolean {
	if (!pendingGameLaunch) return false;
	const view = views.get(results);
	if (!view) return false;
	if ((pendingGameLaunch.private === true) !== view.isPrivate()) return false;
	const request = pendingGameLaunch;
	pendingGameLaunch = undefined;
	view.player.play(launchCard(request));
	return true;
}

function clearGamesCatalogCache(): void {
	try {
		delete storage[gamesCacheKey];
	} catch {}
	resetGamesLoader();
}

export function readGamesViewState(results: HTMLElement): GamesViewState | undefined {
	return views.get(results)?.ui.getState();
}

export function restoreGamesViewState(results: HTMLElement, state: GamesViewState): void {
	views.get(results)?.ui.restoreState(state);
}

export function disposeGames(results: HTMLElement): void {
	views.get(results)?.dispose();
	views.delete(results);
}

type GamesSectionHandle = {
	selectCategory: (category: string) => void;
};

export function renderGames(
	results: HTMLElement,
	actions: { newTab: (value: string) => void },
	options: {
		onCategoryChange?: (category: string) => void;
		isPrivate?: () => boolean;
		onFrame?: (window: Window) => void;
	} = {},
): GamesSectionHandle {
	disposeGames(results);
	const isPrivate = options.isPrivate ?? activeTabIsPrivate;
	const ui = createGamesUI(results, {
		onLaunch(game) {
			player.play(game);
		},
		onNewTab: actions.newTab,
		onRefresh() {
			clearGamesCatalogCache();
			void loadCatalog();
		},
		onCategoryChange: options.onCategoryChange,
		onClosePlayer() {
			player.close();
		},
		isPrivate,
	});
	const player = createGamesPlayer({
		onNewTab: actions.newTab,
		setLibraryVisible(visible) {
			ui.setPlayerOpen(!visible);
			ui.setVisible(visible);
		},
		onPlaytimeChange: () => ui.refreshPreferences(),
		onFrame: options.onFrame,
		isPrivate,
	});
	results.append(player.element);
	const view: GamesView = {
		ui,
		player,
		isPrivate,
		dispose() {
			player.destroy();
			ui.destroy();
		},
	};
	views.set(results, view);
	playPendingGameLaunch(results);
	const panel = results.firstElementChild;
	const isCurrent = () =>
		results.isConnected && results.firstElementChild === panel && views.get(results) === view;

	async function loadCatalog(): Promise<void> {
		if (!isCurrent()) return;
		ui.setLoading(true);
		let primary: GameCard[] = [];
		try {
			primary = await loadImportedGames();
			if (isCurrent()) ui.setGames(primary);
		} catch {
			if (isCurrent()) ui.setGames([]);
		} finally {
			if (isCurrent()) ui.setLoading(false);
		}
		if (!isCurrent()) return;
		try {
			const primaryIds = new Set(primary.map((game) => game.id));
			const searchOnly = await loadSearchOnlyGames(primaryIds);
			if (isCurrent() && searchOnly.length) {
				ui.setGames(dedupeGames([...primary, ...searchOnly]));
			}
		} catch {}
	}

	ui.setLoading(true);
	ui.activate();
	void loadCatalog();
	return {
		selectCategory(category: string) {
			ui.selectCategory(category);
		},
	};
}
