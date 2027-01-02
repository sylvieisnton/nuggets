import { createSignal } from 'solid-js';
import { siteIcon } from '../shared/site-icons';
import { activeTabIsPrivate } from '../tabs/private';
import { loadCatalogImage, loadGamePreviewImage } from './artwork';
import type { PreviewState } from './preview-view';
import type { GameCard } from './ui';
import { gameHue, gameInitials } from './card';

const imageClass = 'nuggets-page-games-preview-image';
const iconClass = 'nuggets-page-games-preview-icon';

const maxPreviewRequests = 4;
const queued = new Set<() => Promise<void>>();
let inFlight = 0;

function drainQueue() {
	while (inFlight < maxPreviewRequests) {
		const task = queued.values().next().value;
		if (!task) break;
		queued.delete(task);
		inFlight++;
		void task()
			.catch(() => {})
			.finally(() => {
				inFlight--;
				drainQueue();
			});
	}
}

function intersectsViewport(preview: HTMLElement, grid: HTMLElement): boolean {
	if (preview.closest('[hidden]')) return false;
	const { left, right, top, bottom } = preview.getBoundingClientRect();
	const viewport = document.documentElement;
	let x1 = Math.max(0, left);
	let y1 = Math.max(0, top);
	let x2 = Math.min(viewport.clientWidth, right);
	let y2 = Math.min(viewport.clientHeight, bottom);
	for (const clip of [grid, grid.closest('.nuggets-page-content')]) {
		if (!clip) continue;
		const rect = clip.getBoundingClientRect();
		x1 = Math.max(x1, rect.left);
		y1 = Math.max(y1, rect.top);
		x2 = Math.min(x2, rect.right);
		y2 = Math.min(y2, rect.bottom);
	}
	return x1 < x2 && y1 < y2;
}

type GamePreviewController = {
	state: () => PreviewState;
	syncHue: () => void;
	setVisible: (visible: boolean) => void;
	setGame: (game: GameCard) => void;
	dispose: () => void;
};

export function createGamePreview(
	preview: () => HTMLElement | undefined,
	grid: () => HTMLElement | undefined,
	initialGame: GameCard,
	isPrivate?: () => boolean,
): GamePreviewController {
	const initialPrivate = isPrivate ? undefined : activeTabIsPrivate();
	const previewIsPrivate = isPrivate ?? (() => initialPrivate === true);
	let game = initialGame;
	let generation = 0;
	let cancelled = false;
	let loading = false;
	let iconLoaded = false;
	let artworkLoaded = false;
	let visible = false;
	const [state, setState] = createSignal<PreviewState>({
		kind: 'initials',
		text: gameInitials(initialGame.title),
	});

	const isCurrent = (gen: number) => {
		if (cancelled || gen !== generation) return false;
		const element = preview();
		return !!element && element.isConnected;
	};

	const mayLoad = (gen: number) => {
		const element = preview();
		const gridElement = grid();
		if (!element || !gridElement) return false;
		return isCurrent(gen) && intersectsViewport(element, gridElement);
	};

	async function paint(gen: number, source: string | undefined, className: string) {
		if (!source || !isCurrent(gen)) return false;
		const image = document.createElement('img');
		image.alt = '';
		image.src = source;
		try {
			await image.decode();
		} catch {
			return false;
		}
		if (!isCurrent(gen)) return false;
		setState({ kind: 'image', src: source, className });
		return true;
	}

	async function loadPreview() {
		const gen = generation;
		if (!mayLoad(gen)) return;
		loading = true;
		const current = game;
		try {
			if (current.image) {
				const cover = await loadCatalogImage(current.image, () => mayLoad(gen));
				if (await paint(gen, cover, imageClass)) {
					if (gen === generation) artworkLoaded = true;
					return;
				}
			}
			if (!mayLoad(gen)) return;
			if (!iconLoaded) {
				const painted = await paint(
					gen,
					await siteIcon(current.url, { private: previewIsPrivate() }),
					iconClass,
				);
				if (gen === generation) iconLoaded = painted;
			}
			if (mayLoad(gen)) {
				const painted = await paint(
					gen,
					await loadGamePreviewImage(current.url, () => mayLoad(gen)),
					imageClass,
				);
				if (gen === generation) artworkLoaded = painted;
			}
		} finally {
			if (gen === generation) loading = false;
		}
	}

	function syncHue() {
		const element = preview();
		if (!element) return;
		element.style.setProperty('--game-hue', String(gameHue(game.id || game.title)));
	}

	function queueLoad() {
		if (cancelled || !visible || loading || artworkLoaded) return;
		if (!isCurrent(generation)) return;
		queued.add(loadPreview);
		drainQueue();
	}

	return {
		state,
		syncHue,
		setVisible(next: boolean) {
			visible = next;
			if (!next) queued.delete(loadPreview);
			else queueLoad();
		},
		setGame(next: GameCard) {
			if (next === game) return;
			generation++;
			queued.delete(loadPreview);
			loading = false;
			iconLoaded = false;
			artworkLoaded = false;
			game = next;
			setState({ kind: 'initials', text: gameInitials(next.title) });
			syncHue();
			queueLoad();
		},
		dispose() {
			cancelled = true;
			queued.delete(loadPreview);
		},
	};
}
