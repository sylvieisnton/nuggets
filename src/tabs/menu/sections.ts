import { storage } from '../../shared/storage';

export type SectionKey = 'open' | 'closed';

export type TabMenuSections = Record<SectionKey, boolean>;

export const tabMenuSectionsKey = 'tabMenuSections';

const defaultSections: TabMenuSections = { open: false, closed: true };

export function parseTabMenuSections(value: string | undefined): TabMenuSections {
	if (!value) return { ...defaultSections };
	try {
		const parsed: unknown = JSON.parse(value);
		if (!parsed || typeof parsed !== 'object') return { ...defaultSections };
		const saved = parsed as Record<string, unknown>;
		return {
			open: typeof saved.open === 'boolean' ? saved.open : defaultSections.open,
			closed: typeof saved.closed === 'boolean' ? saved.closed : defaultSections.closed,
		};
	} catch {
		return { ...defaultSections };
	}
}

export function readTabMenuSections(): TabMenuSections {
	return parseTabMenuSections(storage[tabMenuSectionsKey]);
}

export function writeTabMenuSections(sections: TabMenuSections): void {
	try {
		storage[tabMenuSectionsKey] = JSON.stringify(sections);
	} catch {}
}
