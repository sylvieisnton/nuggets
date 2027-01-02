import { createSignal, flush } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
	MAX_FOLDER_PATH_LENGTH,
	addBookmarkFolder,
	bookmarkFolders,
	normalizeFolder,
	readBookmarkFolders,
	readBookmarks,
	type Bookmark,
} from './bookmarks';
import { requestedFolderPath, topLevelOptionLabel } from './folder-ui';
import { FolderDatalist, FolderSelect } from './folder-ui-solid';
import { parseBookmarkAddress } from './library-model';
import { Button, Prompt } from '../pages/ui';
import type { Entry } from '../shared/storage';

let folderDatalistSeq = 0;

function currentFolders(): string[] {
	return bookmarkFolders(readBookmarks(), readBookmarkFolders());
}

function reportInvalid(input: HTMLInputElement, message: string) {
	input.setCustomValidity(message);
	input.reportValidity();
}

function ValidatedInput(props: {
	ref: (input: HTMLInputElement) => void;
	placeholder?: string;
	value?: string;
	maxlength?: number;
}): JSX.Element {
	return (
		<input
			ref={(element) => props.ref(element)}
			value={props.value ?? ''}
			placeholder={props.placeholder}
			maxlength={props.maxlength}
			spellcheck="false"
			onInput={(event) => event.currentTarget.setCustomValidity('')}
		/>
	);
}

export function EditBookmarkDialog(props: {
	entry: Entry | undefined;
	onSave: (entry: Entry) => void;
	onClose: () => void;
}): JSX.Element {
	let dialog!: HTMLDialogElement;
	let name!: HTMLInputElement;
	let url!: HTMLInputElement;
	let folder!: HTMLInputElement;
	let creator!: HTMLDetailsElement;
	let parentSelect!: HTMLSelectElement;
	let newFolderName!: HTMLInputElement;
	const initialFolders = currentFolders();
	const [suggestions, setSuggestions] = createSignal(initialFolders);
	const listId = `nuggets-folder-options-${++folderDatalistSeq}`;

	function createFolder() {
		const requested = requestedFolderPath(parentSelect.value || undefined, newFolderName.value);
		const created = requested ? addBookmarkFolder(requested) : undefined;
		if (!created) {
			reportInvalid(newFolderName, 'Enter a folder name');
			return;
		}
		folder.value = created;
		newFolderName.value = '';
		creator.open = false;
		setSuggestions(currentFolders());
		flush();
		folder.focus();
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const target = parseBookmarkAddress(url.value);
		if (!target) {
			reportInvalid(url, 'Enter a valid website address.');
			return;
		}
		const { entry, onSave } = props;
		const title = name.value.trim() || target.hostname;
		const normalized = normalizeFolder(folder.value);
		dialog.close();
		const favicon =
			entry && URL.parse(entry.url)?.origin === target.origin ? entry.favicon : undefined;
		const next: Entry = { ...entry, title, url: target.href, favicon };
		if (normalized) next.folder = normalized;
		else delete next.folder;
		onSave(next);
	}

	return (
		<Prompt
			title={props.entry ? 'Edit bookmark' : 'Add bookmark'}
			submit="Save"
			onReady={(handles) => {
				dialog = handles.dialog;
				handles.cancel.autofocus = false;
				name.autofocus = true;
				dialog.showModal();
			}}
			onSubmit={submit}
			onClose={() => props.onClose()}
		>
			<label class="nuggets-page-edit-field">
				Name
				<input ref={(element) => (name = element)} value={props.entry?.title ?? ''} />
			</label>
			<label class="nuggets-page-edit-field">
				URL
				<input
					ref={(element) => (url = element)}
					value={props.entry?.url ?? ''}
					required
					inputmode="url"
					spellcheck="false"
					onInput={(event) => event.currentTarget.setCustomValidity('')}
				/>
			</label>
			<label class="nuggets-page-edit-field">
				Folder
				<input
					ref={(element) => (folder = element)}
					value={props.entry?.folder ?? ''}
					list={listId}
					placeholder="Optional folder"
					maxlength={MAX_FOLDER_PATH_LENGTH}
					aria-label="Folder"
					spellcheck="false"
				/>
			</label>
			<FolderDatalist id={listId} folders={suggestions()} />
			<details ref={(element) => (creator = element)} class="nuggets-page-folder-creator">
				<summary>New folder...</summary>
				<label class="nuggets-page-edit-field">
					Parent folder
					<FolderSelect
						ref={(element) => (parentSelect = element)}
						folders={initialFolders}
						placeholder={topLevelOptionLabel}
					/>
				</label>
				<label class="nuggets-page-edit-field">
					New folder name
					<ValidatedInput
						ref={(element) => (newFolderName = element)}
						placeholder="Folder name"
						maxlength={MAX_FOLDER_PATH_LENGTH}
					/>
				</label>
				<Button
					className="nuggets-page-button"
					label="Create folder"
					action={createFolder}
				/>
			</details>
		</Prompt>
	);
}

export function NewFolderDialog(props: {
	defaultParent: string | undefined;
	onCreated: (folder: string) => void;
	onClose: () => void;
}): JSX.Element {
	let dialog!: HTMLDialogElement;
	let parentSelect!: HTMLSelectElement;
	let name!: HTMLInputElement;
	const folders = currentFolders();

	return (
		<Prompt
			title="New folder"
			submit="Create"
			onReady={(handles) => {
				dialog = handles.dialog;
				dialog.showModal();
				name.focus();
			}}
			onSubmit={(event) => {
				event.preventDefault();
				const requested = requestedFolderPath(parentSelect.value || undefined, name.value);
				const created = requested ? addBookmarkFolder(requested) : undefined;
				if (!created) {
					reportInvalid(name, 'Enter a folder name');
					return;
				}
				const { onCreated } = props;
				dialog.close();
				onCreated(created);
			}}
			onClose={() => props.onClose()}
		>
			<label class="nuggets-page-edit-field">
				Parent folder
				<FolderSelect
					ref={(element) => (parentSelect = element)}
					folders={folders}
					placeholder={topLevelOptionLabel}
					selected={props.defaultParent ?? ''}
				/>
			</label>
			<label class="nuggets-page-edit-field">
				Folder name
				<ValidatedInput
					ref={(element) => (name = element)}
					placeholder="Folder name"
					maxlength={MAX_FOLDER_PATH_LENGTH}
				/>
			</label>
		</Prompt>
	);
}

export function AddToFolderDialog(props: {
	entry: Bookmark;
	onChoose: (folder: string | undefined) => void;
	onClose: () => void;
}): JSX.Element {
	let dialog!: HTMLDialogElement;
	let select: HTMLSelectElement | undefined;
	let input!: HTMLInputElement;
	let parentSelect: HTMLSelectElement | undefined;
	const folders = currentFolders();
	const current = () => normalizeFolder(props.entry.folder);

	function choose(folder: string | undefined) {
		const { onChoose } = props;
		dialog.close();
		onChoose(folder);
	}

	return (
		<Prompt
			title="Add to folder"
			submit="Add"
			onReady={(handles) => {
				dialog = handles.dialog;
				dialog.showModal();
			}}
			onSubmit={(event) => {
				event.preventDefault();
				const text = input.value.trim();
				let folder: string | undefined;
				if (text) {
					folder = addBookmarkFolder(
						requestedFolderPath(parentSelect?.value || undefined, text),
					);
					if (!folder) {
						reportInvalid(input, 'Enter a folder name');
						return;
					}
				} else {
					folder = select?.value || undefined;
				}
				if (!folder) {
					reportInvalid(input, 'Choose a folder or enter a new folder name.');
					return;
				}
				choose(folder);
			}}
			onClose={() => props.onClose()}
		>
			{folders.length ? (
				<label class="nuggets-page-edit-field">
					Folder
					<FolderSelect
						ref={(element) => (select = element)}
						folders={folders}
						placeholder="Choose a folder"
						selected={current()}
					/>
				</label>
			) : null}
			<label class="nuggets-page-edit-field">
				{folders.length ? 'Or new folder' : 'Folder'}
				<ValidatedInput
					ref={(element) => (input = element)}
					placeholder="New folder name"
					maxlength={MAX_FOLDER_PATH_LENGTH}
				/>
			</label>
			{folders.length ? (
				<label class="nuggets-page-edit-field">
					New folder parent
					<FolderSelect
						ref={(element) => (parentSelect = element)}
						folders={folders}
						placeholder={topLevelOptionLabel}
						selected={current() ?? ''}
					/>
				</label>
			) : null}
			{current() ? (
				<Button
					className="nuggets-page-button"
					label="Remove from folder"
					action={() => choose(undefined)}
				/>
			) : null}
		</Prompt>
	);
}

export function ClearEntriesDialog(props: {
	title: string;
	submit: string;
	onConfirm: () => void;
	onClose: () => void;
}): JSX.Element {
	let dialog!: HTMLDialogElement;
	return (
		<Prompt
			title={props.title}
			submit={props.submit}
			onReady={(handles) => {
				dialog = handles.dialog;
				dialog.showModal();
			}}
			onSubmit={(event) => {
				event.preventDefault();
				const { onConfirm } = props;
				dialog.close();
				onConfirm();
			}}
			onClose={() => props.onClose()}
		/>
	);
}
