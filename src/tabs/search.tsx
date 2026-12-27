import { For, Show, createMemo, createSignal, flush, onSettled } from 'solid-js';
import { Portal, render, type JSX } from '@solidjs/web';

export type TabSearchItem = {
	title: string;
	url: string;
	active: boolean;
	private?: boolean;
	icon: HTMLElement;
	select: () => void;
};

type TabSearchController = {
	dialog: HTMLDialogElement;
	input: HTMLInputElement;
	show: () => void;
};

let source: (() => TabSearchItem[]) | undefined;
let controller: TabSearchController | undefined;

function normalizedCaption(value: string) {
	const trimmed = value.trim().toLowerCase();
	return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
}

function urlCaption(title: string, url: string) {
	if (!url.trim()) return title.trim() ? '' : 'Nuggets start page';
	if (!title.trim()) return '';
	return normalizedCaption(url) === normalizedCaption(title) ? '' : url;
}

export function initTabSearch(getItems: () => TabSearchItem[]) {
	source = getItems;
}

type TabSearchProps = {
	onReady: (controller: TabSearchController) => void;
};

function TabSearch(props: TabSearchProps): JSX.Element {
	const [query, setQuery] = createSignal('');
	const [highlighted, setHighlighted] = createSignal(0);
	const [revision, setRevision] = createSignal(0);
	let dialog!: HTMLDialogElement;
	let input!: HTMLInputElement;
	let list!: HTMLDivElement;

	const matches = createMemo(() => {
		revision();
		const value = query().trim().toLowerCase();
		return (source?.() ?? []).filter(({ title, url }) =>
			`${title} ${url}`.toLowerCase().includes(value),
		);
	});

	const clampHighlighted = (value: number) => Math.min(value, Math.max(0, matches().length - 1));

	const scrollToHighlighted = () => {
		if (!matches().length) return;
		list.children[highlighted()]?.scrollIntoView({ block: 'nearest' });
	};

	const choose = (index: number) => {
		const item = matches()[index];
		if (!item) return;
		dialog.close();
		item.select();
	};

	const show = () => {
		setHighlighted(0);
		setQuery('');
		setRevision((value) => value + 1);
		flush();
		input.value = '';
		dialog.showModal();
		input.focus();
	};

	const onInput = (event: InputEvent & { currentTarget: HTMLInputElement }) => {
		setHighlighted(0);
		setQuery(event.currentTarget.value);
		setRevision((value) => value + 1);
		flush();
		scrollToHighlighted();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'ArrowDown') {
			setHighlighted(clampHighlighted(Math.min(matches().length - 1, highlighted() + 1)));
		} else if (event.key === 'ArrowUp') {
			setHighlighted(clampHighlighted(Math.max(0, highlighted() - 1)));
		} else if (event.key === 'Escape') {
			event.preventDefault();
			dialog.close();
			return;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			choose(highlighted());
			return;
		} else {
			return;
		}
		event.preventDefault();
		flush();
		scrollToHighlighted();
	};

	onSettled(() => {
		props.onReady({ dialog, input, show });
	});

	return (
		<Portal mount={document.body}>
			<dialog
				class="tab-search"
				aria-label="Search tabs"
				ref={(element) => {
					dialog = element;
				}}
				onClick={(event) => {
					if (event.target === event.currentTarget) dialog.close();
				}}
				onClose={() => {
					input.value = '';
					setHighlighted(0);
					flush();
				}}
			>
				<input
					type="search"
					placeholder="Search open tabs"
					aria-label="Search open tabs"
					spellcheck="false"
					ref={(element) => {
						input = element;
					}}
					value={query()}
					onInput={onInput}
					onKeyDown={onKeyDown}
				/>
				<div
					class="tab-search-list"
					ref={(element) => {
						list = element;
					}}
				>
					<For
						each={matches()}
						fallback={<p class="tab-search-empty">No matching tabs</p>}
					>
						{(item, index) => (
							<button
								type="button"
								class={[
									'tab-search-row',
									{ active: item.active, highlighted: index() === highlighted() },
								]}
								onMouseEnter={() => {
									setHighlighted(index());
									flush();
								}}
								onClick={() => choose(index())}
							>
								<span
									class="tab-search-icon"
									ref={(element) => {
										element.append(item.icon.cloneNode(true));
									}}
								/>
								<span class="tab-search-copy">
									<span class="tab-search-title">
										{item.title || item.url || 'New Tab'}
									</span>
									<Show when={urlCaption(item.title, item.url)}>
										{(caption) => (
											<span class="tab-search-url">{caption()}</span>
										)}
									</Show>
								</span>
								<span class="tab-search-state">
									{[item.private ? 'Private' : '', item.active ? 'Current' : '']
										.filter(Boolean)
										.join(' · ')}
								</span>
							</button>
						)}
					</For>
				</div>
			</dialog>
		</Portal>
	);
}

export function openTabSearch() {
	if (controller?.dialog.open) {
		controller.dialog.close();
		return;
	}
	if (!controller) {
		const host = document.createElement('div');
		render(
			() => (
				<TabSearch
					onReady={(ready) => {
						controller = ready;
					}}
				/>
			),
			host,
		);
	}
	controller?.show();
}
