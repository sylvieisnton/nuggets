export function tabsToClose<T>(tabs: readonly T[], target: T, mode: 'others' | 'below'): T[] {
	const index = tabs.indexOf(target);
	if (index === -1) return [];
	if (mode === 'others') return tabs.filter((tab) => tab !== target);
	return tabs.slice(index + 1);
}

export function closeTabsBelowLabel(vertical: boolean, rtl = false): string {
	if (vertical) return 'Close tabs below';
	return rtl ? 'Close tabs to the left' : 'Close tabs to the right';
}

export function nextActiveTab<T>(
	tabs: readonly T[],
	active: T | undefined,
	closing: readonly T[],
): T | undefined {
	if (active === undefined) return undefined;
	if (!closing.includes(active)) return active;
	const closingSet = new Set(closing);
	const activeIndex = tabs.indexOf(active);
	const right = tabs.slice(activeIndex + 1).find((tab) => !closingSet.has(tab));
	if (right !== undefined) return right;
	for (let index = activeIndex - 1; index >= 0; index--) {
		if (!closingSet.has(tabs[index])) return tabs[index];
	}
	return tabs.find((tab) => !closingSet.has(tab));
}
