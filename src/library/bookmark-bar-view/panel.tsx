import { For, Match, Show, Switch } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { icon } from '../../shared/icons';
import {
	MAX_FOLDER_PATH_LENGTH,
	addBookmarkFolder,
	normalizeFolder,
	readBookmarkFolders,
} from '../bookmarks';
import { copyText } from '../../shared/clipboard';
import { folderIndent, requestedFolderPath, topLevelOptionLabel } from '../folder-ui';
import { BarButton, OverflowList } from './parts';
import type {
	ActionsContent,
	BookmarkBarController,
	EditContent,
	FoldersContent,
	NewFolderContent,
	OverflowContent,
	PanelState,
} from './types';

function ActionsMenu(props: {
	content: ActionsContent;
	controller: BookmarkBarController;
}): JSX.Element {
	return (
		<>
			<BarButton
				role="menuitem"
				label="Open"
				symbol={icon('external')}
				onClick={() => {
					props.controller.close(true);
					props.controller.actions.open(props.content.bookmark.url);
				}}
			/>
			<BarButton
				role="menuitem"
				label="Open in new tab"
				symbol={icon('plus')}
				onClick={() => {
					props.controller.close(true);
					props.controller.actions.newTab(props.content.bookmark.url);
				}}
			/>
			<BarButton
				role="menuitem"
				label="Copy link"
				symbol={icon('copy')}
				onClick={() => {
					props.controller.close(true);
					void copyText(props.content.bookmark.url);
				}}
			/>
			<BarButton
				role="menuitem"
				label="Add to folder"
				symbol={icon('folder')}
				onClick={() =>
					props.controller.folderChooser(
						props.content.index,
						props.content.bookmark,
						props.content.anchor,
						props.content.point,
					)
				}
			/>
			<div class="popup-separator" role="separator" />
			<BarButton
				role="menuitem"
				label="Edit"
				symbol={icon('pencil')}
				onClick={() =>
					props.controller.edit(
						props.content.index,
						props.content.bookmark,
						props.content.anchor,
					)
				}
			/>
			<BarButton
				role="menuitem"
				label="Delete"
				symbol={icon('trash')}
				onClick={() => props.controller.update(props.content.index, props.content.bookmark)}
			/>
		</>
	);
}

function FolderChooser(props: {
	content: FoldersContent;
	controller: BookmarkBarController;
}): JSX.Element {
	const isSelected = (folder: string) => {
		const current = props.content.current;
		return current !== undefined && current.toLowerCase() === folder.toLowerCase();
	};
	const moveTo = (folder: string | undefined) => {
		props.controller.update(props.content.index, props.content.bookmark, {
			title: props.content.bookmark.title,
			url: props.content.bookmark.url,
			folder,
		});
		props.controller.actions.notice?.(
			folder === undefined ? 'Removed from folder' : `Added to ${folder}`,
		);
	};
	return (
		<>
			<Show
				when={props.content.folders.length}
				fallback={<p class="bb-hint">No folders yet</p>}
			>
				<For each={props.content.folders}>
					{(folder) => (
						<BarButton
							class="bb-folder-choice"
							label={folder}
							symbol={icon(isSelected(folder) ? 'check' : 'folder')}
							ariaCurrent={isSelected(folder) ? 'true' : undefined}
							style={
								{
									'--bb-folder-depth': String(folderIndent(folder)),
								} as JSX.CSSProperties
							}
							onClick={() => moveTo(folder)}
						/>
					)}
				</For>
			</Show>
			<BarButton
				label="New folder..."
				symbol={icon('folder')}
				onClick={() =>
					props.controller.newFolderForm(props.content.anchor, {
						point: props.content.point,
						parent: props.content.current,
						assign: moveTo,
					})
				}
			/>
			<Show when={props.content.current !== undefined}>
				<div class="popup-separator" role="separator" />
				<BarButton
					label="Remove from folder"
					symbol={icon('folder')}
					onClick={() => moveTo(undefined)}
				/>
			</Show>
		</>
	);
}

function EditForm(props: { content: EditContent; controller: BookmarkBarController }): JSX.Element {
	let titleInput!: HTMLInputElement;
	let urlInput!: HTMLInputElement;
	let folderInput!: HTMLInputElement;
	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		const input = urlInput.value.trim();
		const target = URL.parse(input.includes('://') ? input : `https://${input}`);
		if (
			!target ||
			!['https:', 'http:', 'nuggets:'].includes(target.protocol) ||
			!target.hostname
		) {
			urlInput.setCustomValidity('Enter a valid website address');
			urlInput.reportValidity();
			return;
		}
		const current = props.content;
		const sameUrl = input === current.bookmark.url || target.href === current.bookmark.url;
		const name = titleInput.value.trim() || target.hostname;
		props.controller.update(current.index, current.bookmark, {
			title: name,
			url: sameUrl ? current.bookmark.url : target.href,
			folder: normalizeFolder(folderInput.value),
		});
	};
	return (
		<form class="bb-edit" onSubmit={submit}>
			<strong>Edit bookmark</strong>
			<label>
				Name
				<input
					ref={(element) => {
						titleInput = element;
						element.spellcheck = false;
					}}
					value={props.content.bookmark.title}
				/>
			</label>
			<label>
				URL
				<input
					ref={(element) => {
						urlInput = element;
						element.spellcheck = false;
					}}
					value={props.content.bookmark.url}
					required
					onInput={() => urlInput.setCustomValidity('')}
				/>
			</label>
			<label>
				Folder
				<input
					ref={(element) => {
						folderInput = element;
						element.spellcheck = false;
					}}
					value={props.content.bookmark.folder ?? ''}
					placeholder="Optional folder"
					maxlength={MAX_FOLDER_PATH_LENGTH}
					aria-label="Folder"
					list={props.content.suggestionsId}
				/>
			</label>
			<datalist id={props.content.suggestionsId}>
				<For each={props.content.folders}>{(folder) => <option value={folder} />}</For>
			</datalist>
			<div class="bb-edit-actions">
				<BarButton label="Cancel" onClick={() => props.controller.close(true)} />
				<BarButton type="submit" label="Save" />
			</div>
		</form>
	);
}

function NewFolderForm(props: {
	content: NewFolderContent;
	controller: BookmarkBarController;
}): JSX.Element {
	let parentSelect!: HTMLSelectElement;
	let nameInput!: HTMLInputElement;
	const selectedParent = () => {
		const wanted = props.content.options.parent?.trim().toLowerCase();
		if (!wanted) return '';
		return props.content.folders.find((folder) => folder.toLowerCase() === wanted) ?? '';
	};
	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		const current = props.content;
		const requested = requestedFolderPath(parentSelect.value || undefined, nameInput.value);
		if (!requested) {
			nameInput.setCustomValidity('Enter a folder name');
			nameInput.reportValidity();
			return;
		}
		const normalized = normalizeFolder(requested)?.toLowerCase();
		const existing = readBookmarkFolders().some(
			(folder) => folder.toLowerCase() === normalized,
		);
		const name = addBookmarkFolder(requested);
		if (!name) {
			nameInput.setCustomValidity('Enter a folder name');
			nameInput.reportValidity();
			return;
		}
		if (current.options.assign) {
			current.options.assign(name);
			return;
		}
		props.controller.close(true);
		props.controller.actions.changed();
		props.controller.actions.notice?.(
			existing ? `Folder "${name}" already exists` : `Folder "${name}" created`,
		);
	};
	return (
		<form class="bb-edit" onSubmit={submit}>
			<strong>New folder</strong>
			<label>
				Parent folder
				<select ref={parentSelect} value={selectedParent()}>
					<option value="">{topLevelOptionLabel}</option>
					<For each={props.content.folders}>
						{(folder) => <option value={folder}>{folder}</option>}
					</For>
				</select>
			</label>
			<label>
				Folder name
				<input
					ref={(element) => {
						nameInput = element;
						element.spellcheck = false;
					}}
					placeholder="Folder name"
					maxlength={MAX_FOLDER_PATH_LENGTH}
					onInput={() => nameInput.setCustomValidity('')}
				/>
			</label>
			<div class="bb-edit-actions">
				<BarButton label="Cancel" onClick={() => props.controller.close(true)} />
				<BarButton type="submit" label="Create" />
			</div>
		</form>
	);
}

export function PanelContent(props: {
	state: PanelState;
	controller: BookmarkBarController;
}): JSX.Element {
	return (
		<Switch>
			<Match when={props.state.content.kind === 'overflow'}>
				<OverflowList
					content={props.state.content as OverflowContent}
					controller={props.controller}
				/>
			</Match>
			<Match when={props.state.content.kind === 'actions'}>
				<ActionsMenu
					content={props.state.content as ActionsContent}
					controller={props.controller}
				/>
			</Match>
			<Match when={props.state.content.kind === 'folders'}>
				<FolderChooser
					content={props.state.content as FoldersContent}
					controller={props.controller}
				/>
			</Match>
			<Match when={props.state.content.kind === 'edit'}>
				<EditForm
					content={props.state.content as EditContent}
					controller={props.controller}
				/>
			</Match>
			<Match when={props.state.content.kind === 'new-folder'}>
				<NewFolderForm
					content={props.state.content as NewFolderContent}
					controller={props.controller}
				/>
			</Match>
		</Switch>
	);
}
