import { For, Show, createSignal, flush } from 'solid-js';
import {
	ALL_FOLDERS,
	readBookmarkFolders,
	readBookmarks,
	resolveFolderFilter,
	writeBookmarks,
	moveBookmark as moveBookmarkInList,
	reorderBookmark as reorderBookmarkInList,
	type Bookmark,
} from '../bookmarks';
import {
	bookmarkFileTooLargeResult,
	importBookmarksHtml,
	maxBookmarkHtmlBytes,
	type BookmarkImportResult,
} from '../bookmark-html';
import { clearDownloads } from '../downloads';
import { beginHistoryUndo, isHistoryUndoCurrent, mergeHistorySnapshot } from '../history-undo';
import {
	AddToFolderDialog,
	ClearEntriesDialog,
	EditBookmarkDialog,
	NewFolderDialog,
} from '../library-dialogs';
import { buildLibraryModel, type LibraryModel } from '../library-model';
import { bookmarkFilterSectionId, bookmarkSectionFilter } from '../../pages/sections';
import { Empty, Glyph } from '../../pages/ui';
import { editEntry, readEntries, writeEntries, type Entry } from '../../shared/storage';
import { showUndoToast } from '../../shared/undo-toast';
import { bookmarkTools } from './tools';
import { openSettings } from './config';
import { EntryGroup } from './entries';
import { FolderFilter } from './folders';
import { ImportCard, LibrarySettings } from './settings';
import type { DropPlace, LibraryController, LibraryOptions, RowActions } from './types';
import { notify } from '../../shared/utils';

const libraryControllers = new WeakMap<HTMLElement, LibraryController>();

export function updateLibraryEntryIcon(results: HTMLElement, url: string, favicon?: string): void {
	libraryControllers.get(results)?.updateEntryIcon(url, favicon);
}

export function createLibrary(options: LibraryOptions): LibraryController {
	const { page, actions, state } = options;
	const [model, setModel] = createSignal<LibraryModel | undefined>(undefined, {
		ownedWrite: true,
	});
	const [entryIcons, setEntryIcons] = createSignal<ReadonlyMap<string, string | undefined>>(
		new Map(),
		{
			ownedWrite: true,
		},
	);
	const faviconFor = (entry: Entry) => {
		const icons = entryIcons();
		return icons.has(entry.url) ? icons.get(entry.url) : entry.favicon;
	};
	let importResult: BookmarkImportResult | undefined;
	let importInput: HTMLInputElement | undefined;
	let folderFilter: HTMLDivElement | undefined;
	let bookmarkFolder = bookmarkSectionFilter(state.active.get('bookmarks') ?? '');

	const results = () => options.shell().results;
	const rows = () => Array.from(results().querySelectorAll<HTMLElement>('.nuggets-page-entry'));
	const rowFor = (url: string) => rows().find((row) => row.dataset.url === url);
	const focusSearch = () => options.searchInput().focus();
	const readPageEntries = (): Entry[] =>
		page === 'bookmarks' ? readBookmarks() : readEntries(page);

	function save(entries: Entry[]) {
		if (page === 'bookmarks') writeBookmarks(entries);
		else writeEntries(page, entries);
		options.refresh();
		actions.changed();
	}

	function restoreEntry(entry: Entry, index: number) {
		if (page === 'downloads') return;
		const entries = readPageEntries();
		if (entries.some((item) => item.url === entry.url)) return;
		const next = [...entries];
		next.splice(Math.max(0, Math.min(index, next.length)), 0, entry);
		save(next);
		if (!options.shell().root.isConnected) return;
		const target = rowFor(entry.url)?.querySelector<HTMLButtonElement>('.nuggets-page-visit');
		if (target) target.focus();
		else focusSearch();
	}

	function update(original: Entry, replacement?: Entry) {
		const entries = readPageEntries();
		const index = entries.findIndex((entry) => entry.url === original.url);
		if (index === -1) return;
		const removed = replacement ? undefined : entries[index];
		save(editEntry(entries, index, replacement));
		if (removed) {
			showUndoToast(page === 'bookmarks' ? 'Bookmark removed' : 'History entry removed', () =>
				restoreEntry(removed, index),
			);
		}
		const targetUrl = replacement?.url ?? original.url;
		const current = rows();
		const row =
			current.find((entry) => entry.dataset.url === targetUrl) ??
			current[Math.min(index, current.length - 1)];
		const next = row?.querySelector<HTMLButtonElement>(
			replacement || page === 'downloads'
				? '.nuggets-page-entry-actions button'
				: '.nuggets-page-visit',
		);
		if (next) next.focus();
		else focusSearch();
	}

	function reorder(next: Bookmark[], url: string) {
		writeBookmarks(next);
		actions.changed();
		options.refresh();
		rowFor(url)?.querySelector<HTMLButtonElement>('.nuggets-page-drag-handle')?.focus();
	}

	function moveEntry(bookmark: Bookmark, offset: number) {
		const bookmarks = readBookmarks();
		const next = moveBookmarkInList(bookmarks, bookmark.url, offset);
		if (next.every((item, index) => item.url === bookmarks[index]?.url)) return;
		reorder(next, bookmark.url);
	}

	function dropEntry(url: string, targetUrl: string, place: DropPlace) {
		const bookmarks = readBookmarks();
		const from = bookmarks.findIndex((item) => item.url === url);
		const target = bookmarks.findIndex((item) => item.url === targetUrl);
		if (from === -1 || target === -1) return;
		let to = place === 'before' ? target : target + 1;
		if (from < to) to -= 1;
		if (to === from || to < 0 || to >= bookmarks.length) return;
		reorder(reorderBookmarkInList(bookmarks, from, to), url);
	}

	function addBookmark() {
		options.shell().openDialog((close) => (
			<EditBookmarkDialog
				entry={undefined}
				onClose={close}
				onSave={(entry) => {
					const entries = readBookmarks();
					const existing = entries.find((item) => item.url === entry.url);
					const merged: Entry = {
						...existing,
						...entry,
						time: Date.now(),
						favicon: existing?.favicon,
					};
					if (entry.folder) merged.folder = entry.folder;
					else delete merged.folder;
					save([merged, ...entries.filter((item) => item.url !== entry.url)]);
					const visit = results().querySelector<HTMLButtonElement>('.nuggets-page-visit');
					if (visit) visit.focus();
					else focusSearch();
				}}
			/>
		));
	}

	function editBookmark(entry: Entry) {
		options
			.shell()
			.openDialog((close) => (
				<EditBookmarkDialog
					entry={entry}
					onClose={close}
					onSave={(replacement) => update(entry, replacement)}
				/>
			));
	}

	function addToFolder(bookmark: Bookmark) {
		options
			.shell()
			.openDialog((close) => (
				<AddToFolderDialog
					entry={bookmark}
					onClose={close}
					onChoose={(folder) => update(bookmark, { ...bookmark, folder })}
				/>
			));
	}

	function openNewFolderDialog(defaultParent?: string) {
		options.shell().openDialog((close) => (
			<NewFolderDialog
				defaultParent={defaultParent}
				onClose={close}
				onCreated={(folder) => {
					options.refresh();
					actions.changed();
					notify(`Folder "${folder}" created`);
				}}
			/>
		));
	}

	function clearEntries() {
		if (page === 'downloads') {
			clearDownloads();
			options.refresh();
		} else {
			const previous = readEntries('history');
			const undoToken = beginHistoryUndo();
			save([]);
			if (previous.length) {
				showUndoToast('History cleared', () => {
					if (!isHistoryUndoCurrent(undoToken)) return;
					const live = readEntries('history');
					save(mergeHistorySnapshot(live, previous));
					focusSearch();
				});
			}
		}
		focusSearch();
	}

	const clearLabel = page === 'downloads' ? 'Clear downloads' : 'Clear history';

	function confirmClear() {
		options
			.shell()
			.openDialog((close) => (
				<ClearEntriesDialog
					title={
						page === 'downloads' ? 'Clear download history?' : 'Clear browsing history?'
					}
					submit={clearLabel}
					onClose={close}
					onConfirm={clearEntries}
				/>
			));
	}

	async function importFile(file: File) {
		openSettings.add('bookmarks');
		const report = (result: BookmarkImportResult) => {
			importResult = result;
			options.refresh();
			if (result.ok) actions.changed();
			notify(result.message);
		};
		if (file.size > maxBookmarkHtmlBytes) {
			report(bookmarkFileTooLargeResult());
			return;
		}
		let text: string;
		try {
			text = await file.text();
		} catch {
			report({
				ok: false,
				message: 'Could not read that file. Try choosing it again.',
				summary: {
					total: 0,
					added: 0,
					duplicates: 0,
					unsupported: 0,
					limited: 0,
					folders: [],
				},
			});
			return;
		}
		report(importBookmarksHtml(text));
	}

	function selectSection(id: string) {
		bookmarkFolder = bookmarkSectionFilter(id);
		options.refresh();
		const sectionId = bookmarkFilterSectionId(bookmarkFolder);
		if (
			Array.from(results().querySelectorAll<HTMLElement>('.nuggets-page-card')).some(
				(card) => card.dataset.section === sectionId,
			)
		) {
			options.reveal(sectionId);
		}
	}

	const rowActions: RowActions = {
		open: (url) => actions.open(url),
		newTab: (url) => actions.newTab(url),
		remove: (entry) => update(entry),
		edit: editBookmark,
		move: moveEntry,
		drop: dropEntry,
		addToFolder,
	};

	const BookmarkTools = () =>
		bookmarkTools({
			addBookmark,
			model,
			getImportInput: () => importInput,
			setImportInput: (input) => {
				importInput = input;
			},
			importFile,
		});

	const controller: LibraryController = {
		header: (search) => (
			<>
				<div class="nuggets-page-tools">
					{search}
					{page === 'bookmarks' ? (
						<BookmarkTools />
					) : (
						<button
							type="button"
							class="nuggets-page-button"
							disabled={model() !== undefined && !model()!.total}
							onClick={confirmClear}
						>
							<Glyph name="trash" />
							{clearLabel}
						</button>
					)}
				</div>
				{page === 'bookmarks' ? (
					<div
						ref={(element) => (folderFilter = element)}
						class="nuggets-page-folder-filter"
						role="group"
						aria-label="Filter bookmarks by folder"
					>
						<Show when={model()?.folders} keyed>
							{(folders) => (
								<FolderFilter
									model={folders}
									onNewFolder={openNewFolderDialog}
									onSelect={(value, toggle) => {
										bookmarkFolder =
											toggle && bookmarkFolder === value
												? ALL_FOLDERS
												: value;
										options.refresh();
									}}
								/>
							)}
						</Show>
					</div>
				) : null}
				<p class="nuggets-page-status" role="status" hidden={!model()?.status}>
					{model()?.status ?? ''}
				</p>
			</>
		),
		content: () => (
			<Show when={model()} keyed>
				{(current) => (
					<>
						<LibrarySettings page={page} changed={actions.changed}>
							{page === 'bookmarks' ? (
								<ImportCard
									result={current.importResult}
									onChooseFile={() => importInput?.click()}
								/>
							) : null}
						</LibrarySettings>
						{current.empty ? (
							<Empty symbol={current.empty.symbol} title={current.empty.title} />
						) : null}
						<For each={current.groups}>
							{(group) => (
								<EntryGroup
									page={page}
									group={group}
									total={current.total}
									actions={rowActions}
									faviconFor={faviconFor}
								/>
							)}
						</For>
					</>
				)}
			</Show>
		),
		refresh(query) {
			const entries = readPageEntries();
			if (page === 'bookmarks') {
				bookmarkFolder = resolveFolderFilter(
					entries,
					bookmarkFolder,
					readBookmarkFolders(),
				);
				state.active.set('bookmarks', bookmarkFilterSectionId(bookmarkFolder));
				state.sectionHandler = selectSection;
				options.shell().syncSections();
				state.syncActive('bookmarks');
			}
			const active = document.activeElement;
			const focused =
				active instanceof HTMLElement && folderFilter?.contains(active)
					? active.dataset.filter
					: undefined;
			libraryControllers.set(options.shell().results, controller);
			setEntryIcons(new Map());
			setModel(buildLibraryModel(page, entries, query, bookmarkFolder, importResult));
			flush();
			if (focused !== undefined) {
				Array.from(folderFilter?.querySelectorAll<HTMLButtonElement>('button') ?? [])
					.find((item) => item.dataset.filter === focused)
					?.focus({ preventScroll: true });
			}
		},
		importFile: (file) => void importFile(file),
		updateEntryIcon(url, favicon) {
			setEntryIcons((current) => new Map(current).set(url, favicon));
			flush();
		},
	};
	return controller;
}
