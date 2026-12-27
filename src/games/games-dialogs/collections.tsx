import { For, Show, createSignal, flush } from 'solid-js';
import type { GameCard } from '../card';
import {
	createCollection,
	deleteCollection,
	maxCollectionNameLength,
	readCollections,
	renameCollection,
	setGameInCollection,
	type GameCollection,
} from '../preferences';
import { openPrompt, type PromptDialogHandles } from './prompt';

function CollectionNameDialog(props: {
	parent: HTMLElement;
	title: string;
	submit: string;
	initial: string;
	placeholder?: string;
	syncPreferences: () => void;
	apply: (name: string) => boolean;
}): () => void {
	let input!: HTMLInputElement;
	let handles: PromptDialogHandles;
	handles = openPrompt({
		parent: props.parent,
		title: props.title,
		submit: props.submit,
		children: () => (
			<label class="nuggets-page-edit-field">
				Collection name
				<input
					ref={(element) => {
						input = element;
					}}
					value={props.initial}
					placeholder={props.placeholder}
					maxlength={maxCollectionNameLength}
					spellcheck="false"
					onInput={(event) => {
						event.currentTarget.setCustomValidity('');
					}}
				/>
			</label>
		),
		onSubmit: (event) => {
			event.preventDefault();
			if (!props.apply(input.value)) {
				input.setCustomValidity('Enter a unique collection name');
				input.reportValidity();
				return;
			}
			handles.dialog.close();
			props.syncPreferences();
		},
	});
	input.focus();
	return handles.dispose;
}

export function openNewCollectionDialog(
	parent: HTMLElement,
	options: { game?: GameCard; syncPreferences: () => void },
): () => void {
	return CollectionNameDialog({
		parent,
		title: options.game ? 'Add to new collection' : 'New collection',
		submit: 'Create',
		initial: '',
		placeholder: 'Collection name',
		syncPreferences: options.syncPreferences,
		apply: (name) => {
			const created = createCollection(name);
			if (!created) return false;
			if (options.game) setGameInCollection(created.id, options.game.url, true);
			return true;
		},
	});
}

export function openRenameCollectionDialog(
	parent: HTMLElement,
	collection: GameCollection,
	options: { syncPreferences: () => void },
): () => void {
	return CollectionNameDialog({
		parent,
		title: 'Rename collection',
		submit: 'Rename',
		initial: collection.name,
		syncPreferences: options.syncPreferences,
		apply: (name) => renameCollection(collection.id, name),
	});
}

export function openDeleteCollectionDialog(
	parent: HTMLElement,
	collection: GameCollection,
	options: { syncPreferences: () => void },
): () => void {
	return openPrompt({
		parent,
		title: 'Delete collection?',
		submit: 'Delete',
		children: () => (
			<p class="nuggets-page-games-collection-confirm">
				{`Delete "${collection.name}"? Games stay in the library.`}
			</p>
		),
		onSubmit: (event, handles) => {
			event.preventDefault();
			deleteCollection(collection.id);
			handles.dialog.close();
			options.syncPreferences();
		},
	}).dispose;
}

export function openCollectionsDialog(
	parent: HTMLElement,
	options: { syncPreferences: () => void },
): () => void {
	let input!: HTMLInputElement;
	const [items, setItems] = createSignal<GameCollection[]>(readCollections());
	const refreshList = () => {
		setItems(readCollections());
		flush();
	};
	let handles: PromptDialogHandles;
	handles = openPrompt({
		parent,
		title: 'Collections',
		submit: 'Create collection',
		children: () => (
			<>
				<label class="nuggets-page-edit-field">
					New collection
					<input
						ref={(element) => {
							input = element;
						}}
						placeholder="Collection name"
						maxlength={maxCollectionNameLength}
						spellcheck="false"
						onInput={(event) => {
							event.currentTarget.setCustomValidity('');
						}}
					/>
				</label>
				<div class="nuggets-page-games-collection-list">
					<Show
						when={items().length > 0}
						fallback={
							<p class="nuggets-page-games-collection-empty">No collections yet.</p>
						}
					>
						<For each={items()}>
							{(collection) => (
								<div class="nuggets-page-games-collection-row">
									<div class="nuggets-page-games-collection-copy">
										<span class="nuggets-page-games-collection-name">
											{collection.name}
										</span>
										<span class="nuggets-page-games-collection-count">
											{`${collection.games.length} ${collection.games.length === 1 ? 'game' : 'games'}`}
										</span>
									</div>
									<button
										type="button"
										class="nuggets-page-button"
										aria-label={`Rename ${collection.name}`}
										onClick={() => {
											handles.dialog.close();
											openRenameCollectionDialog(parent, collection, options);
										}}
									>
										Rename
									</button>
									<button
										type="button"
										class="nuggets-page-button"
										aria-label={`Delete ${collection.name}`}
										onClick={() => {
											handles.dialog.close();
											openDeleteCollectionDialog(parent, collection, options);
										}}
									>
										Delete
									</button>
								</div>
							)}
						</For>
					</Show>
				</div>
			</>
		),
		onSubmit: (event) => {
			event.preventDefault();
			const created = createCollection(input.value);
			if (!created) {
				input.setCustomValidity('Enter a unique collection name');
				input.reportValidity();
				return;
			}
			input.value = '';
			input.setCustomValidity('');
			refreshList();
			options.syncPreferences();
			input.focus();
		},
	});
	input.focus();
	return handles.dispose;
}
