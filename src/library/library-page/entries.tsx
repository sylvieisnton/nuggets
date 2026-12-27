import { For, createMemo, createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { Bookmark } from '../bookmarks';
import { copyText } from '../../shared/clipboard';
import { showContextMenu, type ContextMenuEntry } from '../../shared/context-menu';
import { formatSize } from '../downloads';
import { Glyph, IconButton } from '../../pages/ui';
import { iconIsDark } from '../../shared/site-icons';
import type { Entry } from '../../shared/storage';
import { showUrlDetail, type Library, type LibraryGroup } from '../library-model';
import { timeFormat } from './config';
import type { DropPlace, RowActions } from './types';

function SiteIcon(props: { favicon: unknown }): JSX.Element {
	const favicon = () =>
		typeof props.favicon === 'string' && /^data:image\/png(?:;base64)?,/i.test(props.favicon)
			? props.favicon
			: undefined;
	const [loadedSource, setLoadedSource] = createSignal<string | undefined>(undefined, {
		ownedWrite: true,
	});
	const image = createMemo(() => {
		const source = favicon();
		if (!source) return;
		const element = document.createElement('img');
		element.alt = '';
		element.onload = () => {
			setLoadedSource(source);
			void iconIsDark(element).then((dark) => element.classList.toggle('dark-icon', dark));
		};
		element.src = source;
		return element;
	});
	return (
		<span class="nuggets-page-site-icon">
			{image() && loadedSource() === favicon() ? image() : <Glyph name="globe" />}
		</span>
	);
}

function bindBookmarkDrag(
	handle: HTMLButtonElement,
	url: string,
	drop: (targetUrl: string, place: DropPlace) => void,
) {
	handle.addEventListener('pointerdown', (down) => {
		if (!down.isPrimary || down.button !== 0) return;
		const row = handle.closest<HTMLElement>('.nuggets-page-entry');
		if (!row) return;
		down.preventDefault();
		handle.focus({ preventScroll: true });
		const pointerId = down.pointerId;
		const startY = down.clientY;
		const controller = new AbortController();
		const { signal } = controller;
		let dragging = false;
		let targetRow: HTMLElement | undefined;
		let place: DropPlace = 'before';

		const clearIndicator = () => {
			targetRow?.classList.remove('drop-before', 'drop-after');
			targetRow = undefined;
		};
		const finish = (commit: boolean) => {
			if (signal.aborted) return;
			controller.abort();
			row.classList.remove('dragging');
			const targetUrl = targetRow?.dataset.url;
			const dropPlace = place;
			clearIndicator();
			if (commit && dragging && targetUrl && targetUrl !== url) drop(targetUrl, dropPlace);
		};
		const updateIndicator = (clientY: number) => {
			const scope = row.closest<HTMLElement>('.nuggets-page-results') ?? document;
			const rows = Array.from(scope.querySelectorAll<HTMLElement>('.nuggets-page-entry'));
			let next: HTMLElement | undefined;
			let nextPlace: DropPlace = 'before';
			for (const candidate of rows) {
				const rect = candidate.getBoundingClientRect();
				if (clientY <= rect.bottom || candidate === rows[rows.length - 1]) {
					next = candidate;
					nextPlace = clientY < rect.top + rect.height / 2 ? 'before' : 'after';
					break;
				}
			}
			if (!next || next === row) {
				clearIndicator();
				return;
			}
			if (next !== targetRow || nextPlace !== place) {
				clearIndicator();
				targetRow = next;
				place = nextPlace;
				targetRow.classList.add(place === 'before' ? 'drop-before' : 'drop-after');
			}
		};

		window.addEventListener(
			'pointermove',
			(event) => {
				if (event.pointerId !== pointerId) return;
				if (!dragging) {
					if (Math.abs(event.clientY - startY) < 5) return;
					dragging = true;
					row.classList.add('dragging');
				}
				event.preventDefault();
				updateIndicator(event.clientY);
			},
			{ signal },
		);
		window.addEventListener(
			'pointerup',
			(event) => {
				if (event.pointerId !== pointerId) return;
				if (dragging) updateIndicator(event.clientY);
				finish(true);
			},
			{ signal },
		);
		window.addEventListener(
			'pointercancel',
			(event) => {
				if (event.pointerId === pointerId) finish(false);
			},
			{ signal },
		);
		window.addEventListener('blur', () => finish(false), { signal });
		window.addEventListener(
			'keydown',
			(event) => {
				if (event.key !== 'Escape' || !dragging) return;
				event.preventDefault();
				finish(false);
			},
			{ signal },
		);
	});
}

function EntryRow(props: {
	page: Library;
	entry: Entry;
	favicon: string | undefined;
	index: number;
	total: number;
	actions: RowActions;
}): JSX.Element {
	const canMoveUp = () => props.index > 0;
	const canMoveDown = () => props.index !== -1 && props.index < props.total - 1;
	const folder = () =>
		props.page === 'bookmarks' && typeof props.entry.folder === 'string' && props.entry.folder
			? props.entry.folder
			: undefined;
	const time = () => {
		const value = props.entry.time;
		if (props.page === 'bookmarks' || typeof value !== 'number') return undefined;
		return Number.isFinite(new Date(value).getTime()) ? value : undefined;
	};
	const size = () => formatSize((props.entry as Entry & { size?: number }).size);
	const move = (offset: number) => props.actions.move(props.entry as Bookmark, offset);
	const remove = () => props.actions.remove(props.entry);
	const edit = () => props.actions.edit(props.entry);
	const copyDownloadLink = () => void copyText(props.entry.url, 'Download link copied');

	function menu(): ContextMenuEntry[] {
		const { url } = props.entry;
		if (props.page === 'downloads') {
			return [
				{ label: 'Copy download link', icon: 'copy', action: copyDownloadLink },
				'separator',
				{ label: 'Remove from downloads', icon: 'trash', action: remove },
			];
		}
		const visit: ContextMenuEntry[] = [
			{ label: 'Open', icon: 'external', action: () => props.actions.open(url) },
			{ label: 'Open in new tab', icon: 'plus', action: () => props.actions.newTab(url) },
			{ label: 'Copy link', icon: 'copy', action: () => void copyText(url) },
		];
		if (props.page === 'history') {
			return [
				...visit,
				'separator',
				{ label: 'Remove from history', icon: 'trash', action: remove },
			];
		}
		const bookmark = props.entry as Bookmark;
		return [
			...visit,
			{
				label: 'Add to folder',
				icon: 'folder',
				action: () => props.actions.addToFolder(bookmark),
			},
			...(canMoveUp() ? [{ label: 'Move up', icon: 'up', action: () => move(-1) }] : []),
			...(canMoveDown() ? [{ label: 'Move down', icon: 'down', action: () => move(1) }] : []),
			'separator',
			{ label: 'Edit bookmark', icon: 'pencil', action: edit },
			{ label: 'Remove bookmark', icon: 'trash', action: remove },
		];
	}

	const visitContent = () => (
		<>
			<SiteIcon favicon={props.favicon} />
			<span class="nuggets-page-entry-copy">
				<span class="nuggets-page-entry-title">{props.entry.title || props.entry.url}</span>
				{folder() ? (
					<span class="nuggets-page-bookmark-folder" title={`Folder: ${folder()}`}>
						<Glyph name="folder" />
						{folder()}
					</span>
				) : null}
				{showUrlDetail(props.entry.title, props.entry.url) ? (
					<span class="nuggets-page-detail">{props.entry.url}</span>
				) : null}
			</span>
		</>
	);

	return (
		<li
			class="nuggets-page-entry"
			data-url={props.entry.url}
			onContextMenu={(event) => showContextMenu(event.currentTarget, event, menu())}
		>
			{props.page === 'bookmarks' ? (
				<button
					ref={(element) =>
						bindBookmarkDrag(element, props.entry.url, (targetUrl, place) =>
							props.actions.drop(props.entry.url, targetUrl, place),
						)
					}
					type="button"
					class="nuggets-page-drag-handle"
					title="Drag to reorder"
					aria-label={`Reorder ${props.entry.title || props.entry.url}`}
					onKeyDown={(event) => {
						if (event.key === 'ArrowUp' && canMoveUp()) {
							event.preventDefault();
							move(-1);
						} else if (event.key === 'ArrowDown' && canMoveDown()) {
							event.preventDefault();
							move(1);
						}
					}}
				>
					<Glyph name="grip" />
				</button>
			) : null}
			{props.page === 'downloads' ? (
				<div class="nuggets-page-visit" title={props.entry.url}>
					{visitContent()}
				</div>
			) : (
				<button
					type="button"
					class="nuggets-page-visit"
					title={props.entry.url}
					onClick={(event) =>
						event.ctrlKey || event.metaKey
							? props.actions.newTab(props.entry.url)
							: props.actions.open(props.entry.url)
					}
					onAuxClick={(event) => {
						if (event.button !== 1) return;
						event.preventDefault();
						props.actions.newTab(props.entry.url);
					}}
				>
					{visitContent()}
				</button>
			)}
			{time() !== undefined ? (
				<span class="nuggets-page-timestamp">
					{timeFormat.format(time())}
					{size() ? <span class="nuggets-page-timestamp-size">{size()}</span> : null}
				</span>
			) : null}
			<div class="nuggets-page-entry-actions">
				{props.page === 'bookmarks' ? (
					<IconButton label="Edit bookmark" symbol="pencil" action={edit} />
				) : null}
				{props.page === 'downloads' ? (
					<>
						<IconButton
							label="Copy download link"
							symbol="copy"
							action={copyDownloadLink}
						/>
						<IconButton label="Remove from downloads" symbol="trash" action={remove} />
					</>
				) : (
					<>
						<IconButton
							label="Open in new tab"
							symbol="plus"
							action={() => props.actions.newTab(props.entry.url)}
						/>
						<IconButton
							label={
								props.page === 'history' ? 'Remove from history' : 'Remove bookmark'
							}
							symbol="trash"
							action={remove}
						/>
					</>
				)}
			</div>
		</li>
	);
}

export function EntryGroup(props: {
	page: Library;
	group: LibraryGroup;
	total: number;
	actions: RowActions;
	faviconFor: (entry: Entry) => string | undefined;
}): JSX.Element {
	return (
		<section class="nuggets-page-card" data-section={props.group.section}>
			<h2 class="nuggets-page-group-title">{props.group.title}</h2>
			<ul class="nuggets-page-list">
				<For each={props.group.rows}>
					{(row) => (
						<EntryRow
							page={props.page}
							entry={row.entry}
							favicon={props.faviconFor(row.entry)}
							index={row.index}
							total={props.total}
							actions={props.actions}
						/>
					)}
				</For>
			</ul>
		</section>
	);
}
