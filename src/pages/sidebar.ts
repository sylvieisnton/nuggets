import type { Route } from './routes';
import { storage } from '../shared/storage';

export const pageSidebarKey = 'pageSidebar';
export const gamesSidebarKey = 'gamesSidebar';

type PageSidebarPreference = 'expanded' | 'collapsed';

function sidebarKeyFor(page: Route): string {
	return page === 'games' ? gamesSidebarKey : pageSidebarKey;
}

export function resolvePageSidebar(page: Route, saved: unknown): PageSidebarPreference {
	if (saved === 'expanded' || saved === 'collapsed') return saved;
	return page === 'games' ? 'collapsed' : 'expanded';
}

export function readPageSidebar(page: Route): PageSidebarPreference {
	return resolvePageSidebar(page, storage[sidebarKeyFor(page)]);
}

export function writePageSidebar(page: Route, preference: PageSidebarPreference): void {
	try {
		storage[sidebarKeyFor(page)] = preference;
	} catch {}
}
