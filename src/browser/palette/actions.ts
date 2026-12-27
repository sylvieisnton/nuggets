import type { PaletteAction, PaletteItem, PaletteKeywords } from './types';

const actionRegistry = new Map<string, PaletteAction>();

export function normalizeKeywords(keywords: PaletteKeywords | undefined): string[] {
	if (keywords === undefined) return [];
	const values = typeof keywords === 'string' ? [keywords] : keywords;
	return values.map((value) => value.trim()).filter(Boolean);
}

export function registerPaletteAction(action: PaletteAction): () => void {
	const id = action.id.trim();
	if (!id) throw new Error('Palette actions require an id.');
	const stored: PaletteAction = {
		...action,
		id,
		keywords: normalizeKeywords(action.keywords),
	};
	actionRegistry.set(id, stored);
	return () => {
		if (actionRegistry.get(id) === stored) actionRegistry.delete(id);
	};
}

export function unregisterPaletteAction(id: string): void {
	actionRegistry.delete(id);
}

export function registeredPaletteActions(): PaletteAction[] {
	return [...actionRegistry.values()].filter((action) => action.available?.() !== false);
}

export function registeredPaletteItems(): PaletteItem[] {
	return registeredPaletteActions().map((action) => ({
		id: `action:${action.id}`,
		type: 'action',
		title: action.title,
		subtitle: action.subtitle,
		keywords: ['action', 'command', ...normalizeKeywords(action.keywords)],
		icon: action.icon ?? 'shuffle',
		run: action.run,
	}));
}
