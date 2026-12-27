import type { Bookmark } from '../bookmarks';

export type Point = { x: number; y: number };

export type BookmarkBarActions = {
	open: (value: string) => void;
	newTab: (value: string) => void;
	changed: () => void;
	hideBar: () => void;
	notice?: (message: string) => void;
};

export type NewFolderOptions = {
	point?: Point;
	assign?: (folder: string) => void;
	parent?: string;
};

export type BarRefs = {
	strip?: HTMLDivElement;
	rail?: HTMLDivElement;
	overflow?: HTMLButtonElement;
	all?: HTMLButtonElement;
	panel?: HTMLDivElement;
};

export type PanelMode = 'menu' | 'list' | 'dialog';

type OverflowEntry = { bookmark: Bookmark; index: number };

export type OverflowContent = { kind: 'overflow'; entries: OverflowEntry[] };

export type ActionsContent = {
	kind: 'actions';
	bookmark: Bookmark;
	index: number;
	anchor: HTMLElement;
	point?: Point;
};

export type FoldersContent = {
	kind: 'folders';
	bookmark: Bookmark;
	index: number;
	anchor: HTMLElement;
	point?: Point;
	folders: string[];
	current: string | undefined;
};

export type EditContent = {
	kind: 'edit';
	bookmark: Bookmark;
	index: number;
	folders: string[];
	suggestionsId: string;
};

export type NewFolderContent = {
	kind: 'new-folder';
	folders: string[];
	options: NewFolderOptions;
};

export type PanelContent =
	| { kind: 'none' }
	| OverflowContent
	| ActionsContent
	| FoldersContent
	| EditContent
	| NewFolderContent;

export type PanelState = {
	label: string;
	mode: PanelMode;
	content: PanelContent;
};

export type BookmarkBarController = {
	entries: () => readonly Bookmark[];
	visibleCount: () => number;
	overflowHidden: () => boolean;
	panel: () => PanelState;
	panelId: string | undefined;
	refs: BarRefs;
	actions: BookmarkBarActions;
	setup: () => (() => void) | void;
	render: (actions: BookmarkBarActions) => void;
	isOpen: () => boolean;
	close: (restore?: boolean) => void;
	onPanelKeyDown: (event: KeyboardEvent) => void;
	toggleOverflow: (event: MouseEvent) => void;
	openBookmark: (bookmark: Bookmark) => void;
	showBookmarkActions: (
		index: number,
		bookmark: Bookmark,
		anchor: HTMLElement,
		point?: Point,
	) => void;
	folderChooser: (index: number, bookmark: Bookmark, anchor: HTMLElement, point?: Point) => void;
	update: (
		index: number,
		bookmark: Bookmark,
		replacement?: Pick<Bookmark, 'title' | 'url'> & { folder?: string },
	) => void;
	edit: (index: number, bookmark: Bookmark, anchor: HTMLElement) => void;
	newFolderForm: (anchor: HTMLElement, options?: NewFolderOptions) => void;
};
