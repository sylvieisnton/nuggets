export const gamepadFocusableSelector = [
	'button:not([disabled])',
	'input:not([disabled])',
	'select:not([disabled])',
	'a[href]',
	'[tabindex]:not([tabindex="-1"])',
].join(',');

export function isGamepadCandidate(element: HTMLElement, grid?: Element | null): boolean {
	if (grid && element === grid) return false;
	if (element.closest('[hidden]')) return false;
	if (element.matches('.nuggets-page-games-favorite')) return false;
	return element.getClientRects().length > 0;
}

export function gamepadControlFor(
	element: HTMLElement | null | undefined,
): HTMLElement | undefined {
	if (!element) return undefined;
	if (
		element.matches(
			'.nuggets-page-games-card, .nuggets-page-games-favorite, .nuggets-page-games-restore',
		)
	) {
		return element;
	}
	const wrap = element.closest<HTMLElement>('.nuggets-page-games-card-wrap');
	if (wrap) return wrap.querySelector<HTMLElement>('.nuggets-page-games-card') ?? element;
	return element;
}
