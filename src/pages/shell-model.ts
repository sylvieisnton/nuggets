import type { JSX } from '@solidjs/web';
import { readBookmarkFolders, readBookmarks } from '../library/bookmarks';
import { bookmarkSections, pageSections, type PageSection } from './sections';
import type { Route as InternalPage } from './routes';

export type SectionHandler = (id: string) => void;

export type NavigationState = {
	active: Map<InternalPage, string>;
	pending?: { route: InternalPage; id: string };
	sectionHandler?: SectionHandler;
	page?: InternalPage;
	syncActive: (route?: InternalPage) => void;
};

export type DialogView = (close: () => void) => JSX.Element;

export type NavigationActions = {
	open: (value: string) => void;
	newTab: (value: string) => void;
};

export type ShellOptions = {
	page: InternalPage | undefined;
	title: string;
	actions: NavigationActions;
	state: NavigationState;
	selectSection: (route: InternalPage, id: string) => void;
	header?: () => JSX.Element;
	content?: () => JSX.Element;
	onDropFile?: (file: File) => void;
};

export type Shell = {
	readonly root: HTMLElement;
	readonly results: HTMLElement;
	syncSidebar: () => void;
	syncSections: () => void;
	openDialog: (view: DialogView) => void;
	unmount: () => void;
};

export const expandedNavSections = new Set<InternalPage>();
export const dropActiveClass = 'nuggets-page-drop-active';

export function sectionsFor(key: InternalPage): PageSection[] {
	return key === 'bookmarks'
		? bookmarkSections(readBookmarks(), readBookmarkFolders())
		: [...(pageSections[key] ?? [])];
}

export function sectionSignature(sections: readonly PageSection[]): string {
	return sections.map((section) => `${section.id}\u0000${section.label}`).join('\u0001');
}
