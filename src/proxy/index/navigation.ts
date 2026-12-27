import type { NavigationLike } from './types.ts';

export function pageNavigation(page: Window): NavigationLike | undefined {
	try {
		const navigation = (page as unknown as { navigation?: NavigationLike }).navigation;
		if (navigation && typeof navigation.addEventListener === 'function') return navigation;
	} catch {}
	return undefined;
}

export function historyState(page: Window): unknown {
	try {
		return page.history.state;
	} catch {
		return null;
	}
}

export function historyLength(page: Window): number {
	try {
		return page.history.length;
	} catch {
		return 1;
	}
}

export function stripFragment(value: string): string {
	try {
		const url = new URL(value);
		url.hash = '';
		return url.href;
	} catch {
		return value;
	}
}

export function fragmentOf(value: string): string {
	const index = value.indexOf('#');
	return index === -1 ? '' : value.slice(index);
}
