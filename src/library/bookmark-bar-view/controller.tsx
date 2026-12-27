import { createSignal, flush } from 'solid-js';
import { render } from '@solidjs/web';
import { editEntry, storage } from '../../shared/storage';
import {
	bookmarkFolders,
	normalizeFolder,
	readBookmarkFolders,
	readBookmarks,
	writeBookmarks,
	type Bookmark,
} from '../bookmarks';
import {
	closeContextMenuFor,
	popupGap,
	popupMargin,
	showContextMenu,
} from '../../shared/context-menu';
import { BookmarkBar } from './bar';
import type {
	BarRefs,
	BookmarkBarActions,
	BookmarkBarController,
	NewFolderOptions,
	PanelContent,
	PanelMode,
	PanelState,
	Point,
} from './types';
import { cycleFocus } from '../../shared/utils';

let folderDatalistSeq = 0;

export function createBookmarkBar(container: HTMLElement): BookmarkBarController {
	container.classList.add('bookmark-bar');
	container.setAttribute('role', 'group');
	container.setAttribute('aria-label', 'Bookmarks bar');
	container.replaceChildren();

	const [entries, setEntries] = createSignal<Bookmark[]>([]);
	const [visibleCount, setVisibleCount] = createSignal(0);
	const [overflowHidden, setOverflowHidden] = createSignal(false);
	const [panel, setPanel] = createSignal<PanelState>({
		label: '',
		mode: 'menu',
		content: { kind: 'none' },
	});
	const refs: BarRefs = {};
	const panelId = container.id ? `${container.id}-popup` : undefined;

	let stored: string | undefined;
	let visible = 0;
	let width = 0;
	let invoker: HTMLElement | undefined;
	let mode: PanelMode = 'menu';

	const isOpen = () => refs.panel!.matches(':popover-open');

	function close(restore = false): void {
		if (!isOpen()) return;
		refs.panel!.hidePopover();
		refs.overflow!.setAttribute('aria-expanded', 'false');
		if (restore) {
			const target =
				invoker?.isConnected && !invoker.hidden
					? invoker
					: refs.overflow!.hidden
						? refs.all!
						: refs.overflow!;
			target.focus();
		}
	}

	function show(
		anchor: HTMLElement,
		label: string,
		nextMode: PanelMode,
		content: PanelContent,
		point?: Point,
	): void {
		const panelElement = refs.panel!;
		if (!isOpen() && anchor instanceof HTMLButtonElement) anchor.focus();
		invoker = anchor instanceof HTMLButtonElement ? anchor : undefined;
		mode = nextMode;
		setPanel({ label, mode: nextMode, content });
		flush();
		if (!isOpen()) panelElement.showPopover();
		refs.overflow!.setAttribute('aria-expanded', String(anchor === refs.overflow));
		const rect = anchor.getBoundingClientRect();
		const root = document.documentElement;
		const usable = point && (point.x !== 0 || point.y !== 0) ? point : undefined;
		const left =
			usable?.x ??
			(anchor === refs.overflow ? rect.right - panelElement.offsetWidth : rect.left);
		const top = usable?.y ?? rect.bottom + popupGap;
		panelElement.style.left = `${Math.max(popupMargin, Math.min(left, root.clientWidth - panelElement.offsetWidth - popupMargin))}px`;
		panelElement.style.top = `${Math.max(popupMargin, Math.min(top, root.clientHeight - panelElement.offsetHeight - popupMargin))}px`;
		panelElement.querySelector<HTMLElement>('button, input')?.focus();
	}

	function update(
		index: number,
		bookmark: Bookmark,
		replacement?: Pick<Bookmark, 'title' | 'url'> & { folder?: string },
	): void {
		const latest = readBookmarks();
		const matches = (entry?: Bookmark) =>
			entry?.url === bookmark.url && entry.title === bookmark.title;
		const target = matches(latest[index]) ? index : latest.findIndex(matches);
		close(true);
		if (target === -1) return renderBar(controller.actions);
		const edited = replacement && { ...latest[target], ...replacement };
		if (edited) {
			if (edited.url !== bookmark.url) delete edited.favicon;
			const folder = normalizeFolder(edited.folder);
			if (folder) edited.folder = folder;
			else delete edited.folder;
		}
		writeBookmarks(editEntry(latest, target, edited));
		renderBar(controller.actions);
		controller.actions.changed();
	}

	function edit(index: number, bookmark: Bookmark, anchor: HTMLElement): void {
		const folders = bookmarkFolders(readBookmarks(), readBookmarkFolders());
		const suggestionsId = `bb-folder-options-${++folderDatalistSeq}`;
		show(anchor, 'Edit bookmark', 'dialog', {
			kind: 'edit',
			bookmark,
			index,
			folders,
			suggestionsId,
		});
		refs.panel!.querySelector<HTMLInputElement>('.bb-edit input')?.select();
	}

	function newFolderForm(anchor: HTMLElement, options: NewFolderOptions = {}): void {
		const folders = bookmarkFolders(readBookmarks(), readBookmarkFolders());
		show(anchor, 'New folder', 'dialog', { kind: 'new-folder', folders, options });
		refs.panel!.querySelector<HTMLInputElement>('.bb-edit input')?.focus();
	}

	function folderChooser(
		index: number,
		bookmark: Bookmark,
		anchor: HTMLElement,
		point?: Point,
	): void {
		const folders = bookmarkFolders(readBookmarks(), readBookmarkFolders());
		const current = normalizeFolder(bookmark.folder);
		show(anchor, 'Add to folder', 'list', {
			kind: 'folders',
			bookmark,
			index,
			anchor,
			point,
			folders,
			current,
		});
	}

	function showBookmarkActions(
		index: number,
		bookmark: Bookmark,
		anchor: HTMLElement,
		point?: Point,
	): void {
		show(
			anchor,
			'Bookmark actions',
			'menu',
			{ kind: 'actions', bookmark, index, anchor, point },
			point,
		);
	}

	function toggleOverflow(event: MouseEvent): void {
		event.preventDefault();
		if (isOpen() && invoker === refs.overflow) return close(true);
		const overflowEntries = entries()
			.slice(visible)
			.map((bookmark, i) => ({ bookmark, index: i + visible }));
		show(refs.overflow!, 'More bookmarks', 'list', {
			kind: 'overflow',
			entries: overflowEntries,
		});
	}

	function onPanelKeyDown(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			event.preventDefault();
			close(true);
			return;
		}
		if (mode === 'dialog') return;
		const arrow = event.key === 'ArrowDown' || event.key === 'ArrowUp';
		if (!arrow && event.key !== 'Home' && event.key !== 'End') return;
		event.preventDefault();
		const buttons = refs.panel!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
		if (arrow) cycleFocus(buttons, event.key === 'ArrowDown' ? 1 : -1);
		else buttons[event.key === 'Home' ? 0 : buttons.length - 1]?.focus();
	}

	function handleContainerContextMenu(event: MouseEvent): void {
		const target = event.target;
		if (target instanceof Node && refs.panel!.contains(target)) return;
		if (event.defaultPrevented) return;
		event.preventDefault();
		close();
		const point =
			event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : undefined;
		showContextMenu(container, event, [
			{
				label: 'New folder',
				icon: 'folder',
				action: () => newFolderForm(container, { point }),
			},
			'separator',
			{
				label: 'Hide bookmarks bar',
				icon: 'star',
				action: () => controller.actions.hideBar(),
			},
		]);
	}

	function fit(): void {
		if (container.hidden) return;
		const active = document.activeElement;
		const items = Array.from(refs.rail!.querySelectorAll<HTMLButtonElement>('button.bb-entry'));
		setVisibleCount(items.length);
		flush();
		const fits = (item: HTMLElement, bounds: DOMRect) => {
			const { left, right } = item.getBoundingClientRect();
			return left >= bounds.left && right <= bounds.right;
		};
		const available = refs.strip!.getBoundingClientRect();
		setOverflowHidden(!items.length || fits(items[items.length - 1], available));
		flush();
		const bounds = refs.rail!.getBoundingClientRect();
		const clipped = items.findIndex((item) => !fits(item, bounds));
		const count = clipped < 0 ? items.length : clipped;
		setVisibleCount(count);
		flush();
		if (visible !== count || width !== available.width) close(true);
		if (active === refs.overflow && refs.overflow!.hidden)
			(items[visible] ?? refs.all!).focus();
		else if (
			active instanceof HTMLElement &&
			items.includes(active as HTMLButtonElement) &&
			active.hidden
		)
			refs.overflow!.focus();
		visible = count;
		width = available.width;
	}

	function renderBar(next: BookmarkBarActions): void {
		controller.actions = next;
		const wasHidden = container.hidden;
		container.hidden = storage.bar !== 'on';
		if (container.hidden) {
			closeContextMenuFor(container);
			return close();
		}
		if (stored === storage.bookmarks && refs.rail!.childNodes.length) {
			if (wasHidden) fit();
			return;
		}
		const currentItems = Array.from(
			refs.rail!.querySelectorAll<HTMLButtonElement>('button.bb-entry'),
		);
		const active = currentItems.findIndex((item) => item === document.activeElement);
		close(true);
		stored = storage.bookmarks;
		setEntries(readBookmarks());
		flush();
		fit();
		if (active !== -1) {
			const items = Array.from(
				refs.rail!.querySelectorAll<HTMLButtonElement>('button.bb-entry'),
			);
			const item = items[Math.min(active, visible - 1)];
			(item ?? (refs.overflow!.hidden ? refs.all! : refs.overflow!)).focus();
		}
	}

	function setup(): () => void {
		refs.overflow!.popoverTargetElement = refs.panel!;
		const observer = new ResizeObserver(() => fit());
		observer.observe(container);
		void document.fonts.ready.then(() => fit());
		const onContextMenu = (event: Event) => {
			if (event instanceof MouseEvent) handleContainerContextMenu(event);
		};
		container.addEventListener('contextmenu', onContextMenu);
		return () => {
			observer.disconnect();
			container.removeEventListener('contextmenu', onContextMenu);
		};
	}

	const controller: BookmarkBarController = {
		entries,
		visibleCount,
		overflowHidden,
		panel,
		panelId,
		refs,
		actions: undefined as unknown as BookmarkBarActions,
		setup,
		render: renderBar,
		isOpen,
		close,
		onPanelKeyDown,
		toggleOverflow,
		openBookmark(bookmark: Bookmark) {
			close(true);
			controller.actions.open(bookmark.url);
		},
		showBookmarkActions,
		folderChooser,
		update,
		edit,
		newFolderForm,
	};

	render(() => <BookmarkBar controller={controller} />, container);
	return controller;
}
