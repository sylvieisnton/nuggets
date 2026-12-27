import { createSignal, flush, For } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import { defaultSuggestionLimit, suggestAddress, type AddressSuggestion } from './autocomplete';
import { icon } from '../shared/icons';

type SuggestionField = {
	input: HTMLInputElement;
	allowEmpty: boolean;
	place: () => void;
	listboxId: string;
	listbox: () => HTMLDivElement | undefined;
	list: () => AddressSuggestion[];
	index: () => number;
	open: () => boolean;
	setListbox: (element: HTMLDivElement) => void;
	hide: () => void;
	choose: (suggestion: AddressSuggestion) => void;
	move: (delta: number) => void;
};

let activeField: SuggestionField | undefined;

function hideSuggestions(): void {
	activeField?.hide();
}

function SuggestionListbox(props: { field: SuggestionField }): JSX.Element {
	return (
		<div
			id={props.field.listboxId}
			ref={(element) => props.field.setListbox(element)}
			class="address-suggestions"
			role="listbox"
			hidden={!props.field.open()}
		>
			<For each={props.field.list()}>
				{(suggestion, index) => (
					<div
						class={
							props.field.index() === index()
								? 'address-suggestion highlighted'
								: 'address-suggestion'
						}
						id={`${props.field.listboxId}-option-${index()}`}
						role="option"
						aria-selected={props.field.index() === index() ? 'true' : 'false'}
						onPointerDown={(event) => {
							if (event.pointerType === 'mouse') event.preventDefault();
						}}
						onClick={() => props.field.choose(suggestion)}
					>
						<span
							class="address-suggestion-icon"
							aria-hidden="true"
							innerHTML={icon(
								suggestion.source === 'bookmark' ? 'bookmark' : 'history',
							)}
						></span>
						<span class="address-suggestion-copy">
							<span class="address-suggestion-title">
								{suggestion.title || suggestion.url}
							</span>
							<span class="address-suggestion-url">{suggestion.url}</span>
						</span>
					</div>
				)}
			</For>
		</div>
	);
}

function createSuggestionField(
	input: HTMLInputElement,
	anchor: HTMLElement,
	allowEmpty: boolean,
	navigate: (url: string) => void,
): { field: SuggestionField; refresh: (resetHighlight: boolean) => void } {
	const [list, setList] = createSignal<AddressSuggestion[]>([]);
	const [index, setIndex] = createSignal(-1);
	const [open, setOpen] = createSignal(false);
	const listboxId = `suggestions-${input.id}`;
	let current: AddressSuggestion[] = [];
	let currentIndex = -1;
	let listbox: HTMLDivElement | undefined;

	const updateActiveDescendant = () => {
		const currentItem = current[currentIndex];
		if (currentItem) {
			input.setAttribute('aria-activedescendant', `${listboxId}-option-${currentIndex}`);
			listbox?.children[currentIndex]?.scrollIntoView?.({ block: 'nearest' });
		} else {
			input.removeAttribute('aria-activedescendant');
		}
	};

	const place = () => {
		if (!listbox) return;
		const rect = anchor.getBoundingClientRect();
		const margin = 8;
		const width = Math.min(Math.max(rect.width, 220), window.innerWidth - margin * 2);
		const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
		const top = rect.bottom + 4;
		const maxHeight = Math.max(80, Math.min(320, window.innerHeight - top - margin));
		const style = listbox.style;
		style.left = `${left}px`;
		style.top = `${top}px`;
		style.width = `${width}px`;
		style.maxHeight = `${maxHeight}px`;
	};

	const hide = () => {
		current = [];
		currentIndex = -1;
		setList([]);
		setIndex(-1);
		setOpen(false);
		flush();
		input.setAttribute('aria-expanded', 'false');
		input.removeAttribute('aria-activedescendant');
		if (activeField === field) activeField = undefined;
	};

	const show = () => {
		if (activeField && activeField !== field) activeField.hide();
		const suggestions = suggestAddress(input.value, undefined, defaultSuggestionLimit);
		if (!suggestions.length) {
			if (activeField === field) hide();
			return;
		}
		activeField = field;
		current = suggestions;
		if (currentIndex >= suggestions.length) currentIndex = -1;
		input.setAttribute('aria-expanded', 'true');
		setList(suggestions);
		setIndex(currentIndex);
		setOpen(true);
		flush();
		updateActiveDescendant();
		place();
	};

	const choose = (suggestion: AddressSuggestion) => {
		hideSuggestions();
		input.value = input.id === 'query' ? '' : suggestion.url;
		navigate(suggestion.url);
		input.blur();
	};

	const move = (delta: number) => {
		const count = current.length;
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
		list,
		index,
		open,
		setListbox: (element) => {
			listbox = element;
		},
		hide,
		choose,
		move,
	};

	const refresh = (resetHighlight: boolean) => {
		if (resetHighlight) {
			currentIndex = -1;
			setIndex(-1);
		}
		const canSuggest = allowEmpty || input.value.trim().length > 0;
		if (!canSuggest) {
			hideSuggestions();
			return;
		}
		show();
	};

	return { field, refresh };
}

export function initAutocomplete(options: { navigate: (url: string) => void }): void {
	const initField = (input: HTMLInputElement, anchor: HTMLElement, allowEmpty: boolean) => {
		const { field, refresh } = createSuggestionField(
			input,
			anchor,
			allowEmpty,
			options.navigate,
		);
		input.setAttribute('role', 'combobox');
		input.setAttribute('aria-autocomplete', 'list');
		input.setAttribute('aria-expanded', 'false');
		input.setAttribute('aria-controls', field.listboxId);
		input.autocomplete = 'off';
		render(() => <SuggestionListbox field={field} />, document.body);
		input.addEventListener('focus', () => refresh(true));
		input.addEventListener('input', () => refresh(true));
		input.addEventListener('focusout', (event) => {
			if (!(event instanceof FocusEvent)) return;
			const next = event.relatedTarget;
			if (next instanceof Node && field.listbox()?.contains(next)) return;
			if (next) hideSuggestions();
		});
		input.addEventListener('keydown', (event) => {
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			const open = activeField === field && field.open();
			if (event.key === 'ArrowDown') {
				event.preventDefault();
				if (!open && (field.allowEmpty || input.value.trim().length > 0)) refresh(true);
				if (activeField === field) field.move(1);
			} else if (event.key === 'ArrowUp') {
				if (!open && (field.allowEmpty || input.value.trim().length > 0)) refresh(true);
				if (activeField === field && field.list().length) {
					event.preventDefault();
					field.move(-1);
				}
			} else if (event.key === 'Escape') {
				if (open) {
					event.preventDefault();
					hideSuggestions();
				}
			} else if (event.key === 'Tab') {
				if (open && field.index() >= 0) {
					const suggestion = field.list()[field.index()];
					if (suggestion) {
						event.preventDefault();
						field.choose(suggestion);
					}
				} else if (open) {
					hideSuggestions();
				}
			} else if (event.key === 'Enter') {
				if (open && field.index() >= 0) {
					const suggestion = field.list()[field.index()];
					if (suggestion) {
						event.preventDefault();
						event.stopPropagation();
						field.choose(suggestion);
					}
				} else if (open) {
					hideSuggestions();
				}
			}
		});
		input.form?.addEventListener('submit', () => hideSuggestions());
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
