import type { GameCard } from '../card';
import type { HiddenGame } from '../preferences';

export type GamesViewState = {
	query: string;
	sort: 'title' | 'provider' | 'playtime';
	category: string;
	scrollTop: number;
};

export type CategoryEntry = {
	id: string;
	label: string;
	icon?: string;
};

export type GameJumpItem = {
	game: GameCard;
	seconds: number;
};

export type GamePreviewHandle = {
	setVisible(visible: boolean): void;
	dispose(): void;
};

export type GamesController = {
	setPanel: (element: HTMLElement) => void;
	setSearchInput: (element: HTMLInputElement) => void;
	setSortInput: (element: HTMLSelectElement) => void;
	setCategories: (element: HTMLElement) => void;
	setGrid: (element: HTMLElement) => void;
	setSpacer: (element: HTMLElement) => void;
	start: () => void;
	panelHidden: () => boolean;
	countLabelText: () => string;
	countLabelHidden: () => boolean;
	emptyHidden: () => boolean;
	randomDisabled: () => boolean;
	refreshDisabled: () => boolean;
	clearPlaytimeHidden: () => boolean;
	categories: () => CategoryEntry[];
	activeCategory: () => string;
	jumpItems: () => GameJumpItem[];
	jumpHidden: () => boolean;
	visibleGames: () => GameCard[];
	visibleStart: () => number;
	columns: () => number;
	spacerHeight: () => number;
	gridElement: () => HTMLElement | undefined;
	isPrivate: () => boolean;
	isFavorite: (url: string) => boolean;
	hiddenEntry: (url: string) => HiddenGame | undefined;
	playtimeSeconds: (url: string) => number;
	onSearchInput: (value: string) => void;
	onSortChange: (value: string) => void;
	randomPlay: () => void;
	openCollectionsDialog: () => void;
	openClearPlaytimeDialog: () => void;
	openSavesDialog: () => void;
	refreshCatalog: () => void;
	launch: (game: GameCard) => void;
	toggleFavorite: (game: GameCard) => void;
	restoreGame: (game: GameCard) => void;
	openGameMenu: (game: GameCard, control: HTMLElement, event: MouseEvent) => void;
	openCategoryMenu: (id: string, control: HTMLElement, event: MouseEvent) => void;
	selectCategoryButton: (id: string) => void;
	attachPreview: (preview: HTMLElement, handle: GamePreviewHandle) => void;
	detachPreview: (preview: HTMLElement) => void;
};
