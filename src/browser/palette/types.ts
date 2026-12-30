import type { CompactGame } from '../../games/types';
import type { Route } from '../../pages/routes';

export type PaletteItemType =
	'tab' | 'bookmark' | 'history' | 'game' | 'page' | 'setting' | 'action';

export type PaletteItem = {
	id: string;
	type: PaletteItemType;
	title: string;
	subtitle?: string;
	keywords?: readonly string[];
	icon?: string;
	art?: { image: string; url: string };
	penalty?: number;
	run: () => void | Promise<void>;
};

export type PaletteGroup = {
	type: PaletteItemType;
	title: string;
	items: PaletteItem[];
};

export type PaletteKeywords = string | readonly string[];

export type PaletteAction = {
	id: string;
	title: string;
	keywords?: PaletteKeywords;
	icon?: string;
	subtitle?: string;
	available?: () => boolean;
	run: () => void | Promise<void>;
};

export type PaletteTab = {
	title: string;
	url: string;
	active: boolean;
	private?: boolean;
	select: () => void;
};

export type PaletteOptions = {
	navigate: (url: string) => void;
	openInternal: (route: Route) => void;
	playGame: (game: CompactGame, isPrivate?: boolean) => void;
	isPrivate?: () => boolean;
	tabs: () => readonly PaletteTab[];
	changed: () => void;
	notice?: (message: string) => void;
};
