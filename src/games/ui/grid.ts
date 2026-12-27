import { flush } from 'solid-js';
import { rowHeight } from '../card';
import type { GamesSignals, GamesState } from './state';

const overscan = 4;
const minColumnWidth = 170;
const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

export function createVirtualGrid(state: GamesState, signals: GamesSignals) {
	const {
		setCountLabelText,
		setCountLabelHidden,
		setEmptyHidden,
		setVisibleGames,
		setVisibleStart,
		setColumns,
		setSpacerHeight,
	} = signals;

	function render() {
		state.renderFrame = 0;
		if (!state.grid) return;
		const count = state.filteredGames.length;
		const label = `${count.toLocaleString()} ${count === 1 ? 'game' : 'games'}`;
		const status = state.loading
			? count
				? `${label}, loading more`
				: 'Loading'
			: count
				? label
				: '';
		setCountLabelText(status);
		setCountLabelHidden(!status);
		setEmptyHidden(state.loading || count !== 0);
		const focused = document.activeElement;
		const focusedCard =
			focused instanceof HTMLElement && state.spacer?.contains(focused)
				? focused.closest<HTMLElement>('.nuggets-page-games-card-wrap')
				: undefined;
		const focusedId = focusedCard?.dataset.gameId;
		const focusedFavorite =
			focused instanceof HTMLElement &&
			focused.classList.contains('nuggets-page-games-favorite');
		const focusedRestore =
			focused instanceof HTMLElement &&
			focused.classList.contains('nuggets-page-games-restore');
		if (!count) {
			state.renderedRange = '';
			setVisibleGames([]);
			setVisibleStart(0);
			setColumns(1);
			setSpacerHeight(0);
			flush();
			if (focusedId !== undefined) state.grid.focus({ preventScroll: true });
			if (!state.loading && state.grid.clientHeight) state.pendingScroll = undefined;
			state.scrollTop = 0;
			return;
		}

		const width = state.grid.clientWidth;
		const height = state.grid.clientHeight;
		if (!width || !height) return;
		const nextColumns = Math.max(1, Math.floor(width / minColumnWidth));
		const rows = Math.ceil(count / nextColumns);
		const contentHeight = rows * rowHeight;
		setSpacerHeight(contentHeight);
		flush();
		const maxScroll = Math.max(0, contentHeight - height);
		if (
			state.pendingScroll !== undefined &&
			(!state.loading || state.pendingScroll <= maxScroll)
		) {
			const offset = Math.min(state.pendingScroll, maxScroll);
			state.pendingScroll = undefined;
			state.grid.scrollTop = offset;
		}
		state.scrollTop = state.grid.scrollTop;
		const startRow = Math.max(0, Math.floor(state.scrollTop / rowHeight) - overscan);
		const endRow = Math.min(
			rows - 1,
			Math.ceil((state.scrollTop + height) / rowHeight) + overscan,
		);
		const start = startRow * nextColumns;
		const end = Math.min((endRow + 1) * nextColumns, count);
		const range = `${start}:${end}:${nextColumns}`;
		if (state.renderedRange === range) {
			flush();
			return;
		}
		state.renderedRange = range;
		setVisibleStart(start);
		setColumns(nextColumns);
		setVisibleGames(state.filteredGames.slice(start, end));
		flush();
		if (focusedId !== undefined) {
			const cards = state.spacer
				? Array.from(
						state.spacer.querySelectorAll<HTMLElement>('.nuggets-page-games-card-wrap'),
					)
				: [];
			const wrap = cards.find((card) => card.dataset.gameId === focusedId);
			const target = wrap
				? focusedFavorite
					? wrap.querySelector<HTMLElement>('.nuggets-page-games-favorite')
					: focusedRestore
						? wrap.querySelector<HTMLElement>('.nuggets-page-games-restore')
						: wrap.querySelector<HTMLElement>('.nuggets-page-games-card')
				: state.grid;
			if (target && document.activeElement !== target) target.focus({ preventScroll: true });
		}
	}

	function scheduleRender() {
		if (!state.renderFrame) state.renderFrame = requestAnimationFrame(render);
	}

	function activate() {
		state.renderedRange = '';
		scheduleRender();
	}

	function onScroll() {
		if (state.grid && state.grid.clientHeight && state.grid.scrollTop !== state.scrollTop) {
			state.pendingScroll = undefined;
			state.scrollTop = state.grid.scrollTop;
		}
		scheduleRender();
	}

	function attachScrollListeners(grid: HTMLElement, signal: AbortSignal) {
		grid.addEventListener('scroll', onScroll, { passive: true, signal });
		const cancelScrollRestore = () => {
			state.pendingScroll = undefined;
		};
		for (const type of ['wheel', 'touchstart', 'touchmove']) {
			grid.addEventListener(type, cancelScrollRestore, { passive: true, signal });
		}
		grid.addEventListener(
			'pointerdown',
			(event) => {
				if (event.target === grid) cancelScrollRestore();
			},
			{ passive: true, signal },
		);
		grid.addEventListener(
			'keydown',
			(event) => {
				if (scrollKeys.has(event.key) && (event.key !== ' ' || event.target === grid))
					cancelScrollRestore();
			},
			{ signal },
		);
	}

	return { render, scheduleRender, activate, attachScrollListeners };
}
