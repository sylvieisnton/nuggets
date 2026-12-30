import { createSignal, flush, For, Show } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import {
	defaultSuggestionLimit,
	inlineCompletion,
	readSuggestionSources,
	suggestAddress,
	type AddressSuggestion,
} from './autocomplete';
import { resolveAddress, searchTemplate } from './address';
import { loadGameSuggestions, suggestGames } from './game-suggestions';
import {
	canSuggestSearches,
	fetchSearchSuggestions,
	searchSuggestionLimit,
} from './search-suggestions';
import { recordRecentGame } from '../games/preferences';
import { GameThumbnail } from '../games/thumbnail';
import type { CompactGame } from '../games/types';
import { icon } from '../shared/icons';
import { preferenceEnabled } from '../shared/preferences';
import { storage } from '../shared/storage';
import { activeTabIsPrivate } from '../tabs/private';

const searchDelayMs = 150;

type SuggestionTab = {
	url: string;
	title: string;
	active: boolean;
	private: boolean;
	select: () => void;
};

export type AutocompleteOptions = {
	navigate: (url: string) => void;
	tabs?: () => readonly SuggestionTab[];
	playGame?: (game: CompactGame) => void;
};

type SuggestionView = {
	local: readonly AddressSuggestion[];
	searches: readonly string[];
	games: readonly CompactGame[];
};

type Item =
	| { kind: 'local'; key: string; suggestion: AddressSuggestion }
	| { kind: 'search'; key: string; text: string }
	| { kind: 'game'; key: string; game: CompactGame };

const emptyView: SuggestionView = { local: [], searches: [], games: [] };

function itemsOf(view: SuggestionView): Item[] {
	return [
		...view.local.map((suggestion): Item => ({
			kind: 'local',
			key: `local:${suggestion.url}`,
			suggestion,
		})),
		...view.searches.map((text): Item => ({ kind: 'search', key: `search:${text}`, text })),
		...view.games.map((game): Item => ({ kind: 'game', key: `game:${game.id}`, game })),
	];
}

type SuggestionField = {
	input: HTMLInputElement;
	allowEmpty: boolean;
	place: () => void;
	listboxId: string;
	listbox: () => HTMLDivElement | undefined;
	view: () => SuggestionView;
	index: () => number;
	open: () => boolean;
	highlighted: () => Item | undefined;
	setListbox: (element: HTMLDivElement) => void;
	hide: () => void;
	choose: (item: Item) => void;
	move: (delta: number) => void;
};

let activeField: SuggestionField | undefined;

function hideSuggestions(): void {
	activeField?.hide();
}

function optionProps(field: SuggestionField, index: () => number, item: () => Item) {
	const selected = () => field.index() === index();
	return {
		get id() {
			return `${field.listboxId}-option-${index()}`;
		},
		role: 'option' as const,
		get 'aria-selected'() {
			return selected() ? ('true' as const) : ('false' as const);
		},
		onPointerDown: (event: PointerEvent) => {
			if (event.pointerType === 'mouse') event.preventDefault();
		},
		onClick: () => field.choose(item()),
	};
}

function highlightClass(base: string, selected: boolean): string {
	return selected ? `${base} highlighted` : base;
}

function LocalRow(props: {
	field: SuggestionField;
	suggestion: AddressSuggestion;
	index: () => number;
}): JSX.Element {
	const item = (): Item => ({
		kind: 'local',
		key: `local:${props.suggestion.url}`,
		suggestion: props.suggestion,
	});
	const symbol = () =>
		props.suggestion.source === 'tab'
			? 'window'
			: props.suggestion.source === 'bookmark'
				? 'bookmark'
				: 'history';
	return (
		<div
			{...optionProps(props.field, props.index, item)}
			class={highlightClass('address-suggestion', props.field.index() === props.index())}
		>
			<span class="address-suggestion-icon" aria-hidden="true" innerHTML={icon(symbol())} />
			<span class="address-suggestion-copy">
				<span class="address-suggestion-title">
					{props.suggestion.title || props.suggestion.url}
				</span>
				<span class="address-suggestion-url">{props.suggestion.url}</span>
			</span>
			<Show when={props.suggestion.source === 'tab'}>
				<span class="address-suggestion-badge">Switch to tab</span>
			</Show>
		</div>
	);
}

function SearchRow(props: {
	field: SuggestionField;
	text: string;
	index: () => number;
}): JSX.Element {
	const item = (): Item => ({ kind: 'search', key: `search:${props.text}`, text: props.text });
	return (
		<div
			{...optionProps(props.field, props.index, item)}
			class={highlightClass('address-suggestion', props.field.index() === props.index())}
		>
			<span class="address-suggestion-icon" aria-hidden="true" innerHTML={icon('search')} />
			<span class="address-suggestion-copy">
				<span class="address-suggestion-title">{props.text}</span>
			</span>
		</div>
	);
}

function GameRow(props: {
	field: SuggestionField;
	game: CompactGame;
	index: () => number;
}): JSX.Element {
	const item = (): Item => ({ kind: 'game', key: `game:${props.game.id}`, game: props.game });
	return (
		<div
			{...optionProps(props.field, props.index, item)}
			class={highlightClass(
				'address-suggestion address-suggestion-game',
				props.field.index() === props.index(),
			)}
			title={props.game.name}
		>
			<GameThumbnail
				class="address-suggestion-art"
				image={props.game.image}
				url={props.game.url}
			/>
			<span class="address-suggestion-copy">
				<span class="address-suggestion-title">{props.game.name}</span>
			</span>
		</div>
	);
}

function SuggestionListbox(props: { field: SuggestionField }): JSX.Element {
	const view = () => props.field.view();
	const searchStart = () => view().local.length;
	const gameStart = () => view().local.length + view().searches.length;
	return (
		<div
			id={props.field.listboxId}
			ref={(element) => props.field.setListbox(element)}
			class="address-suggestions"
			role="listbox"
			hidden={!props.field.open()}
		>
			<div class="address-suggestions-results" role="presentation">
				<For each={view().local}>
					{(suggestion, index) => (
						<LocalRow field={props.field} suggestion={suggestion} index={index} />
					)}
				</For>
				<For each={view().searches}>
					{(text, index) => (
						<SearchRow
							field={props.field}
							text={text}
							index={() => searchStart() + index()}
						/>
					)}
				</For>
			</div>
			<Show when={view().games.length}>
				<div class="address-suggestions-games" role="group" aria-label="Games">
					<div class="address-suggestions-heading" aria-hidden="true">
						Games
					</div>
					<For each={view().games}>
						{(game, index) => (
							<GameRow
								field={props.field}
								game={game}
								index={() => gameStart() + index()}
							/>
						)}
					</For>
				</div>
			</Show>
		</div>
	);
}

function createSuggestionField(
	input: HTMLInputElement,
	anchor: HTMLElement,
	allowEmpty: boolean,
	options: AutocompleteOptions,
): { field: SuggestionField; refresh: (typed: string, byTyping: boolean) => void } {
	const [view, setView] = createSignal<SuggestionView>(emptyView);
	const [index, setIndex] = createSignal(-1);
	const [open, setOpen] = createSignal(false);
	const listboxId = `suggestions-${input.id}`;
	let current: SuggestionView = emptyView;
	let currentIndex = -1;
	let listbox: HTMLDivElement | undefined;
	let generation = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let request: AbortController | undefined;

	const highlighted = () => itemsOf(current)[currentIndex];

	const updateActiveDescendant = () => {
		if (highlighted()) {
			const id = `${listboxId}-option-${currentIndex}`;
			input.setAttribute('aria-activedescendant', id);
			listbox?.querySelector(`#${id}`)?.scrollIntoView?.({ block: 'nearest' });
		} else {
			input.removeAttribute('aria-activedescendant');
		}
	};

	const place = () => {
		if (!listbox) return;
		const rect = anchor.getBoundingClientRect();
		const margin = 8;
		const width = Math.min(Math.max(rect.width, 320), window.innerWidth - margin * 2);
		const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
		const top = rect.bottom + 4;
		const maxHeight = Math.max(80, Math.min(520, window.innerHeight - top - margin));
		const style = listbox.style;
		style.left = `${left}px`;
		style.top = `${top}px`;
		style.width = `${width}px`;
		style.maxHeight = `${maxHeight}px`;
	};

	const close = () => {
		current = emptyView;
		currentIndex = -1;
		setView(emptyView);
		setIndex(-1);
		setOpen(false);
		flush();
		input.setAttribute('aria-expanded', 'false');
		input.removeAttribute('aria-activedescendant');
		if (activeField === field) activeField = undefined;
	};

	/** Stops any pending lookup so that late results cannot reopen the list. */
	const cancel = () => {
		generation += 1;
		clearTimeout(timer);
		request?.abort();
	};

	const hide = () => {
		cancel();
		close();
	};

	const apply = (next: SuggestionView) => {
		if (!itemsOf(next).length) {
			close();
			return;
		}
		if (activeField && activeField !== field) activeField.hide();
		activeField = field;
		const key = highlighted()?.key;
		current = next;
		currentIndex = key ? itemsOf(next).findIndex((item) => item.key === key) : -1;
		input.setAttribute('aria-expanded', 'true');
		setView(next);
		setIndex(currentIndex);
		setOpen(true);
		flush();
		updateActiveDescendant();
		place();
	};

	const stillWanted = (ticket: number) =>
		ticket === generation && (document.activeElement === input || activeField === field);

	const refresh = (typed: string, byTyping: boolean) => {
		if (!allowEmpty && !typed.trim()) {
			hide();
			return;
		}
		cancel();
		const ticket = generation;
		currentIndex = -1;
		const query = typed.trim();
		const isPrivate = activeTabIsPrivate();
		const tabs = (options.tabs?.() ?? []).filter(
			(tab) => !tab.active && tab.url && (isPrivate || !tab.private),
		);
		const local = suggestAddress(
			typed,
			{ ...readSuggestionSources(), tabs },
			defaultSuggestionLimit,
		);
		const engine = storage.engine ?? 'Bing';
		const searching =
			byTyping &&
			!isPrivate &&
			preferenceEnabled('searchSuggestions') &&
			canSuggestSearches(query, engine, resolveAddress(query, engine));
		const lower = query.toLowerCase();
		const playable = byTyping && options.playGame !== undefined;
		apply({
			local,
			searches: searching
				? current.searches.filter((text) => text.toLowerCase().startsWith(lower))
				: [],
			games: playable ? suggestGames(query) : [],
		});
		if (playable && query) {
			void loadGameSuggestions().then((added) => {
				if (added && stillWanted(ticket)) apply({ ...current, games: suggestGames(query) });
			});
		}
		if (!searching) return;
		timer = setTimeout(() => {
			const controller = new AbortController();
			request = controller;
			fetchSearchSuggestions(query, engine, controller.signal)
				.then((found) => {
					if (!stillWanted(ticket)) return;
					const searches = found
						.filter((text) => text.toLowerCase() !== lower)
						.slice(0, searchSuggestionLimit);
					apply({ ...current, searches });
				})
				.catch(() => {});
		}, searchDelayMs);
	};

	const choose = (item: Item) => {
		hide();
		if (item.kind === 'local' && item.suggestion.select) {
			if (input.id === 'query') input.value = '';
			input.blur();
			item.suggestion.select();
			return;
		}
		if (item.kind === 'game') {
			const { game } = item;
			if (input.id === 'query') input.value = '';
			input.blur();
			if (!activeTabIsPrivate()) {
				recordRecentGame({
					url: game.url,
					title: game.name,
					image: game.image,
					source: game.source,
				});
			}
			options.playGame?.(game);
			return;
		}
		const url =
			item.kind === 'local'
				? item.suggestion.url
				: searchTemplate(storage.engine ?? 'Bing').replace(
						/%s/g,
						encodeURIComponent(item.text),
					);
		input.value = input.id === 'query' ? '' : url;
		options.navigate(url);
		input.blur();
	};

	const move = (delta: number) => {
		const count = itemsOf(current).length;
		if (!count) return;
		if (currentIndex < 0) currentIndex = delta > 0 ? 0 : count - 1;
		else currentIndex = (currentIndex + delta + count) % count;
		setIndex(currentIndex);
		flush();
		updateActiveDescendant();
	};

	const field: SuggestionField = {
		input,
		allowEmpty,
		place,
		listboxId,
		listbox: () => listbox,
		view,
		index,
		open,
		highlighted,
		setListbox: (element) => {
			listbox = element;
		},
		hide,
		choose,
		move,
	};

	return { field, refresh };
}

export function initAutocomplete(options: AutocompleteOptions): void {
	const initField = (input: HTMLInputElement, anchor: HTMLElement, allowEmpty: boolean) => {
		const { field, refresh } = createSuggestionField(input, anchor, allowEmpty, options);
		input.setAttribute('role', 'combobox');
		input.setAttribute('aria-autocomplete', 'both');
		input.setAttribute('aria-expanded', 'false');
		input.setAttribute('aria-controls', field.listboxId);
		input.autocomplete = 'off';
		render(() => <SuggestionListbox field={field} />, document.body);
		const reopen = () => refresh(input.value, false);
		input.addEventListener('focus', reopen);
		input.addEventListener('input', (event) => {
			const typed = input.value;
			const { inputType, isComposing } = event as InputEvent;
			if (
				inputType?.startsWith('insert') &&
				!isComposing &&
				input.selectionStart === typed.length
			) {
				const completed = inlineCompletion(typed);
				if (completed) {
					input.value = completed;
					input.setSelectionRange(typed.length, completed.length);
				}
			}
			refresh(typed, true);
		});
		input.addEventListener('focusout', (event) => {
			if (!(event instanceof FocusEvent)) return;
			const next = event.relatedTarget;
			if (next instanceof Node && field.listbox()?.contains(next)) return;
			if (next) hideSuggestions();
		});
		input.addEventListener('keydown', (event) => {
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			const open = activeField === field && field.open();
			const canOpen = field.allowEmpty || input.value.trim().length > 0;
			if (event.key === 'ArrowDown') {
				event.preventDefault();
				if (!open && canOpen) reopen();
				if (activeField === field) field.move(1);
			} else if (event.key === 'ArrowUp') {
				if (!open && canOpen) reopen();
				if (activeField === field && field.open()) {
					event.preventDefault();
					field.move(-1);
				}
			} else if (event.key === 'Escape') {
				if (open) event.preventDefault();
				field.hide();
			} else if (event.key === 'Tab' || event.key === 'Enter') {
				const item = open ? field.highlighted() : undefined;
				if (item) {
					event.preventDefault();
					if (event.key === 'Enter') event.stopPropagation();
					field.choose(item);
				} else {
					field.hide();
				}
			}
		});
		input.form?.addEventListener('submit', () => field.hide());
	};

	initField(
		document.getElementById('address') as HTMLInputElement,
		document.getElementById('navigation') as HTMLElement,
		true,
	);
	initField(
		document.getElementById('query') as HTMLInputElement,
		document.getElementById('search') as HTMLElement,
		false,
	);
	document.addEventListener('pointerdown', (event) => {
		if (!activeField || !(event.target instanceof Node)) return;
		if (
			activeField.listbox()?.contains(event.target) ||
			activeField.input.contains(event.target)
		)
			return;
		hideSuggestions();
	});
	window.addEventListener('resize', () => activeField?.place());
	window.addEventListener('pagechange', hideSuggestions);
}
