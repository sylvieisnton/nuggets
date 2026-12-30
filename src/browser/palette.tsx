import { For, Show, createSignal, flush } from 'solid-js';
import { render } from '@solidjs/web';
import { readBookmarks } from '../library/bookmarks';
import { isGameHidden, readHiddenGames, recordRecentGame } from '../games/preferences';
import { GameThumbnail } from '../games/thumbnail';
import { icon } from '../shared/icons';
import { readEntries } from '../shared/storage';
import { activeTabIsPrivate } from '../tabs/private';
import { availableGames, loadGameSuggestions } from './game-suggestions';
import { registeredPaletteItems } from './palette/actions';
import {
	bookmarkPaletteItems,
	gamePaletteItems,
	historyPaletteItems,
	pagePaletteItems,
	tabPaletteItems,
} from './palette/items';
import { flattenPaletteGroups, searchPalette } from './palette/search';
import { settingPaletteItems, themePaletteItems } from './palette/settings';
import type { PaletteItem, PaletteItemType, PaletteOptions } from './palette/types';
import './palette.scss';

export {
	normalizeKeywords,
	registerPaletteAction,
	registeredPaletteActions,
	registeredPaletteItems,
	unregisterPaletteAction,
} from './palette/actions';
export {
	bookmarkPaletteItems,
	gamePaletteItems,
	historyPaletteItems,
	pagePaletteItems,
	tabPaletteItems,
} from './palette/items';
export {
	flattenPaletteGroups,
	fuzzyScore,
	paletteGroupLimit,
	paletteGroupOrder,
	paletteGroupTitles,
	scorePaletteItem,
	searchPalette,
} from './palette/search';
export { settingPaletteItems, themePaletteItems } from './palette/settings';
export type {
	PaletteAction,
	PaletteGroup,
	PaletteItem,
	PaletteItemType,
	PaletteKeywords,
	PaletteOptions,
	PaletteTab,
} from './palette/types';

export function collectPaletteItems(options: PaletteOptions): PaletteItem[] {
	const hidden = readHiddenGames();
	const games = availableGames().filter(
		(game) => !hidden.length || !isGameHidden(game.url, hidden),
	);
	const isPrivate = options.isPrivate?.() ?? activeTabIsPrivate();
	return [
		...tabPaletteItems(options.tabs()),
		...bookmarkPaletteItems(readBookmarks(), options.navigate),
		...historyPaletteItems(readEntries('history'), options.navigate),
		...gamePaletteItems(games, (game) => {
			if (!isPrivate) {
				recordRecentGame({
					url: game.url,
					title: game.name,
					image: game.image,
					source: game.source,
				});
			}
			options.playGame(game, isPrivate);
		}),
		...pagePaletteItems(options.openInternal),
		...settingPaletteItems(options),
		...themePaletteItems(options),
		...registeredPaletteItems(),
	];
}

type PaletteRow = { item: PaletteItem; index: number };
type PaletteRowGroup = { type: PaletteItemType; title: string; rows: PaletteRow[] };

let paletteOptions: PaletteOptions | undefined;
let dialog: HTMLDialogElement | undefined;
let input: HTMLInputElement | undefined;
let items: PaletteItem[] = [];
let returnFocus: HTMLElement | null = null;

const [expanded, setExpanded] = createSignal(false);
const [groups, setGroups] = createSignal<PaletteRowGroup[]>([]);
const [results, setResults] = createSignal<PaletteItem[]>([]);
const [highlighted, setHighlighted] = createSignal(0);

const listboxId = 'palette-results';
const optionId = (index: number) => `palette-option-${index}`;

export function initPalette(options: PaletteOptions): void {
	paletteOptions = options;
}

export function isPaletteOpen(): boolean {
	return dialog?.open === true;
}

function defaultItemIcon(item: PaletteItem): string {
	switch (item.type) {
		case 'tab':
			return 'window';
		case 'bookmark':
			return 'bookmark';
		case 'history':
			return 'history';
		case 'game':
			return 'gamepad';
		case 'page':
			return 'globe';
		case 'setting':
			return 'settings';
		case 'action':
			return 'shuffle';
	}
}

function scrollToHighlighted(): void {
	dialog?.querySelector('.palette-option.highlighted')?.scrollIntoView({ block: 'nearest' });
}

function highlight(index: number): void {
	if (index < 0 || index >= results().length || index === highlighted()) return;
	setHighlighted(index);
	flush();
	scrollToHighlighted();
}

function moveHighlight(delta: number): void {
	const count = results().length;
	if (!count) return;
	setHighlighted((highlighted() + delta + count) % count);
	flush();
	scrollToHighlighted();
}

function choose(index = highlighted()): void {
	const item = results()[index];
	if (!item) return;
	closePalette();
	try {
		const outcome = item.run();
		if (outcome instanceof Promise) {
			void outcome.catch((error: unknown) => {
				console.error('Command palette action failed', error);
			});
		}
	} catch (error) {
		console.error('Command palette action failed', error);
	}
}

function search(): void {
	if (!input) return;
	const found = searchPalette(items, input.value);
	const flat = flattenPaletteGroups(found);
	let index = 0;
	setGroups(
		found.map((group) => ({
			type: group.type,
			title: group.title,
			rows: group.items.map((item) => ({ item, index: index++ })),
		})),
	);
	setResults(flat);
	setHighlighted(Math.min(highlighted(), Math.max(0, flat.length - 1)));
	flush();
	scrollToHighlighted();
}

async function addLateGames(): Promise<void> {
	if (!(await loadGameSuggestions()) || !paletteOptions || !dialog?.open) return;
	const selected = results()[highlighted()]?.id;
	items = collectPaletteItems(paletteOptions);
	search();
	highlight(results().findIndex((item) => item.id === selected));
}

function PaletteOption(props: PaletteRow) {
	return (
		<div
			class={highlighted() === props.index ? 'palette-option highlighted' : 'palette-option'}
			id={optionId(props.index)}
			role="option"
			aria-selected={highlighted() === props.index ? 'true' : 'false'}
			data-index={String(props.index)}
			onPointerDown={(event) => {
				if (event.pointerType === 'mouse') event.preventDefault();
			}}
			onPointerEnter={() => highlight(props.index)}
			onClick={() => choose(props.index)}
		>
			{props.item.art ? (
				<GameThumbnail
					class="palette-option-art"
					image={props.item.art.image}
					url={props.item.art.url}
				/>
			) : (
				<span
					class="palette-option-icon"
					aria-hidden="true"
					innerHTML={icon(props.item.icon ?? defaultItemIcon(props.item))}
				/>
			)}
			<span class="palette-option-copy">
				<span class="palette-option-title">{props.item.title}</span>
				{props.item.subtitle ? (
					<span class="palette-option-subtitle">{props.item.subtitle}</span>
				) : null}
			</span>
		</div>
	);
}

function PaletteView() {
	return (
		<>
			<div class="palette-search">
				<span class="palette-search-icon" aria-hidden="true" innerHTML={icon('search')} />
				<input
					ref={(element) => {
						input = element;
						element.spellcheck = false;
					}}
					id="palette-input"
					type="search"
					placeholder="Search tabs, bookmarks, history, games, settings, actions"
					aria-label="Search commands"
					role="combobox"
					aria-autocomplete="list"
					aria-expanded={expanded() ? 'true' : 'false'}
					aria-controls={listboxId}
					aria-activedescendant={
						expanded() && highlighted() < results().length
							? optionId(highlighted())
							: undefined
					}
					autocomplete="off"
					onInput={() => {
						setHighlighted(0);
						flush();
						search();
					}}
				/>
			</div>
			<div id={listboxId} class="palette-results" role="listbox" aria-label="Results">
				<Show
					when={results().length}
					fallback={<p class="palette-empty">No matching results</p>}
				>
					<For each={groups()}>
						{(group) => (
							<div
								class="palette-group"
								role="group"
								aria-labelledby={`palette-group-${group.type}`}
							>
								<div class="palette-group-title" id={`palette-group-${group.type}`}>
									{group.title}
								</div>
								<For each={group.rows}>
									{(row) => <PaletteOption item={row.item} index={row.index} />}
								</For>
							</div>
						)}
					</For>
				</Show>
			</div>
			<div class="palette-footer" aria-hidden="true">
				<span class="palette-hint">
					<kbd>↑</kbd>
					<kbd>↓</kbd>
					navigate
				</span>
				<span class="palette-hint">
					<kbd>Enter</kbd>
					run
				</span>
				<span class="palette-hint">
					<kbd>Esc</kbd>
					close
				</span>
			</div>
		</>
	);
}

function resetPalette(): void {
	if (input) input.value = '';
	setExpanded(false);
	setHighlighted(0);
	flush();
}

function buildPalette(): void {
	if (dialog) return;
	const element = document.createElement('dialog');
	element.className = 'palette';
	element.setAttribute('aria-label', 'Command palette');
	dialog = element;
	render(() => <PaletteView />, element);
	document.body.append(element);
	element.addEventListener('keydown', (event) => {
		if (event.isComposing || event.key === 'Process') return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			event.stopPropagation();
			moveHighlight(1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			event.stopPropagation();
			moveHighlight(-1);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			event.stopPropagation();
			choose();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closePalette();
		}
	});
	element.addEventListener('click', (event) => {
		if (event.target === element) closePalette();
	});
	element.addEventListener('cancel', (event) => {
		event.preventDefault();
		closePalette();
	});
	element.addEventListener('close', () => {
		if (!element.open) resetPalette();
	});
}

export function openPalette(): void {
	if (dialog?.open) {
		closePalette();
		return;
	}
	if (!paletteOptions) return;
	buildPalette();
	if (!dialog || !input) return;
	const active = document.activeElement;
	returnFocus = active instanceof HTMLElement ? active : null;
	input.value = '';
	setHighlighted(0);
	items = collectPaletteItems(paletteOptions);
	dialog.showModal();
	setExpanded(true);
	flush();
	search();
	input.focus();
	input.select();
	void addLateGames();
}

export function closePalette(): void {
	if (!dialog?.open) return;
	dialog.close();
	resetPalette();
	const target = returnFocus;
	returnFocus = null;
	if (target && target.isConnected) {
		try {
			target.focus({ preventScroll: true });
		} catch {
			target.focus();
		}
	}
}
