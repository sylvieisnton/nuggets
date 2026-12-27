import { cardGap, rowHeight } from '../card';
import {
	findSpatialTarget,
	gamepadFocusClass,
	pickSpatialTarget,
	type GamepadAction,
	type GamepadDirection,
} from '../gamepad';
import { gamepadControlFor, gamepadFocusableSelector, isGamepadCandidate } from './gamepad-targets';
import type { GameLibrary } from './library';
import type { GamesState } from './state';

export function createGamepadNavigation(
	state: GamesState,
	{
		render,
		library,
	}: {
		render: () => void;
		library: Pick<GameLibrary, 'renderJumpBackIn' | 'updateFilteredGames' | 'selectCategory'>;
	},
) {
	const { renderJumpBackIn, updateFilteredGames, selectCategory } = library;
	let gamepadFocused: HTMLElement | undefined;

	function clearGamepadFocus() {
		gamepadFocused?.classList.remove(gamepadFocusClass);
		gamepadFocused = undefined;
	}

	function focusGamepadTarget(target: HTMLElement) {
		if (gamepadFocused && gamepadFocused !== target) {
			gamepadFocused.classList.remove(gamepadFocusClass);
		}
		gamepadFocused = target;
		target.classList.add(gamepadFocusClass);
		target.focus({ preventScroll: true });
	}

	function openGamepadDialog(): HTMLDialogElement | undefined {
		if (!state.panel) return undefined;
		const dialogs = state.panel.querySelectorAll<HTMLDialogElement>('dialog[open]');
		return dialogs[dialogs.length - 1];
	}

	function gamepadCandidates(scope: ParentNode): HTMLElement[] {
		return Array.from(scope.querySelectorAll<HTMLElement>(gamepadFocusableSelector)).filter(
			(element) => isGamepadCandidate(element, state.grid),
		);
	}

	function revealGamepadTarget(target: HTMLElement) {
		if (!state.spacer || !state.grid) return;
		if (!state.spacer.contains(target)) {
			target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
			return;
		}
		const gridRect = state.grid.getBoundingClientRect();
		const rect = target.getBoundingClientRect();
		const margin = cardGap;
		let nextScroll = state.grid.scrollTop;
		if (rect.top < gridRect.top + margin) {
			nextScroll -= gridRect.top + margin - rect.top;
		} else if (rect.bottom > gridRect.bottom - margin) {
			nextScroll += rect.bottom - (gridRect.bottom - margin);
		}
		if (nextScroll !== state.grid.scrollTop) {
			state.pendingScroll = undefined;
			state.grid.scrollTop = Math.max(0, nextScroll);
			state.scrollTop = state.grid.scrollTop;
			render();
		}
	}

	function focusFirstGamepadTarget(): HTMLElement | undefined {
		const scope: ParentNode = openGamepadDialog() ?? state.panel!;
		const candidates = gamepadCandidates(scope);
		const target =
			candidates.find((element) => element.classList.contains('nuggets-page-games-card')) ??
			candidates[0];
		if (!target) return undefined;
		revealGamepadTarget(target);
		if (target.isConnected) focusGamepadTarget(target);
		return target;
	}

	function moveGamepadFocus(direction: GamepadDirection) {
		const dialog = openGamepadDialog();
		const scope: ParentNode = dialog ?? state.panel!;
		const activeRaw =
			document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
		const current =
			activeRaw && scope.contains(activeRaw) ? gamepadControlFor(activeRaw) : undefined;
		if (!current || current === state.grid || !scope.contains(current)) {
			focusFirstGamepadTarget();
			return;
		}
		const currentRect = current.getBoundingClientRect();
		let target = findSpatialTarget(current, gamepadCandidates(scope), direction);
		if (!target && state.spacer && state.grid && state.spacer.contains(current)) {
			const step = direction === 'down' ? rowHeight : direction === 'up' ? -rowHeight : 0;
			if (step !== 0) {
				const before = state.grid.scrollTop;
				state.pendingScroll = undefined;
				state.grid.scrollTop = Math.max(0, before + step);
				state.scrollTop = state.grid.scrollTop;
				render();
				if (state.grid.scrollTop !== before) {
					const candidates = gamepadCandidates(scope).map((element) => ({
						element,
						rect: element.getBoundingClientRect(),
					}));
					target = pickSpatialTarget(currentRect, candidates, direction);
				}
			}
		}
		if (!target) return;
		revealGamepadTarget(target);
		if (target.isConnected) focusGamepadTarget(target);
	}

	function activateGamepadTarget() {
		if (state.playerOpen) return;
		const dialog = openGamepadDialog();
		const scope: HTMLElement = dialog ?? state.panel!;
		const activeRaw =
			document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
		if (!activeRaw || !scope.contains(activeRaw)) {
			focusFirstGamepadTarget();
			return;
		}
		const control = gamepadControlFor(activeRaw);
		if (!control || control === state.grid) {
			focusFirstGamepadTarget();
			return;
		}
		if (control instanceof HTMLButtonElement) {
			control.click();
			return;
		}
		if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) {
			control.focus();
			return;
		}
		control.click();
	}

	function toggleGamepadFavorite() {
		if (state.playerOpen) return;
		const active =
			document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
		const control = gamepadControlFor(active);
		if (!control) return;
		const wrap = control.closest<HTMLElement>('.nuggets-page-games-card-wrap');
		wrap?.querySelector<HTMLButtonElement>('.nuggets-page-games-favorite')?.click();
	}

	function focusGamepadSearch() {
		if (state.playerOpen) return;
		const dialog = openGamepadDialog();
		if (dialog) {
			const target = dialog.querySelector<HTMLElement>('input, button');
			if (target) focusGamepadTarget(target);
			return;
		}
		if (!state.searchInput) return;
		revealGamepadTarget(state.searchInput);
		focusGamepadTarget(state.searchInput);
		state.searchInput.select?.();
	}

	function switchGamepadCategory(step: -1 | 1) {
		if (state.playerOpen || !state.categories) return;
		const buttons = Array.from(state.categories.children).filter(
			(element): element is HTMLButtonElement => element instanceof HTMLButtonElement,
		);
		if (buttons.length === 0) return;
		const activeIndex = buttons.findIndex((element) => element.classList.contains('is-active'));
		const base = activeIndex === -1 ? 0 : activeIndex;
		const next = buttons[(base + step + buttons.length) % buttons.length];
		const previousFocus =
			document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
		const focusWasInCategories =
			previousFocus !== undefined && state.categories.contains(previousFocus);
		next.click();
		render();
		if (focusWasInCategories) focusGamepadTarget(next);
		else focusFirstGamepadTarget();
	}

	function handleGamepadBack() {
		if (state.playerOpen) return;
		const dialog = openGamepadDialog();
		if (dialog) {
			dialog.close();
			return;
		}
		if (state.searchInput && state.searchInput.value.trim() !== '') {
			clearTimeout(state.searchTimer);
			state.searchInput.value = '';
			state.searchValue = '';
			renderJumpBackIn();
			updateFilteredGames(true);
			render();
			state.grid?.focus({ preventScroll: true });
			return;
		}
		if (state.activeCategory !== 'all') {
			selectCategory('all');
			render();
			state.grid?.focus({ preventScroll: true });
			return;
		}
		state.grid?.focus({ preventScroll: true });
	}

	function handleGamepadAction(action: GamepadAction) {
		if (state.playerOpen) return;
		switch (action) {
			case 'up':
			case 'down':
			case 'left':
			case 'right':
				moveGamepadFocus(action);
				break;
			case 'activate':
				activateGamepadTarget();
				break;
			case 'back':
				handleGamepadBack();
				break;
			case 'favorite':
				toggleGamepadFavorite();
				break;
			case 'search':
				focusGamepadSearch();
				break;
			case 'previous-category':
				switchGamepadCategory(-1);
				break;
			case 'next-category':
				switchGamepadCategory(1);
				break;
		}
	}

	return { clearGamepadFocus, handleGamepadAction };
}
