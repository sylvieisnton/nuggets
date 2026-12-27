import type { JSX } from '@solidjs/web';
import type { Bookmark } from '../bookmarks';
import type { Library } from '../library-model';
import type { NavigationState, Shell } from '../../pages/shell';
import type { Entry } from '../../shared/storage';

type Actions = {
	open: (value: string) => void;
	newTab: (value: string) => void;
	changed: () => void;
};

export type LibraryOptions = {
	page: Library;
	actions: Actions;
	state: NavigationState;
	shell: () => Shell;
	searchInput: () => HTMLInputElement;
	refresh: () => void;
	reveal: (section: string) => void;
};

export type LibraryController = {
	header: (search: JSX.Element) => JSX.Element;
	content: () => JSX.Element;
	refresh: (query: string) => void;
	importFile: (file: File) => void;
	updateEntryIcon: (url: string, favicon?: string) => void;
};

export type DropPlace = 'before' | 'after';

export type RowActions = {
	open: (url: string) => void;
	newTab: (url: string) => void;
	remove: (entry: Entry) => void;
	edit: (entry: Entry) => void;
	move: (bookmark: Bookmark, offset: number) => void;
	drop: (url: string, targetUrl: string, place: DropPlace) => void;
	addToFolder: (bookmark: Bookmark) => void;
};
