import { createSignal, flush, For, onSettled } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import { escapeHtml } from '../shared/utils';
import { icon } from '../shared/icons';
import { cachedSiteIcon, iconIsDark, scheduleSiteIcon } from '../shared/site-icons';
import { readEntries as list, storage, writeEntries as save } from '../shared/storage';
import { internalRoute, routes } from '../pages/routes';
import { defaultShortcuts, migrateShortcuts } from './shortcuts';
import { dismissContextMenu, showContextMenu } from '../shared/context-menu';
import { showUndoToast } from '../shared/undo-toast';
import { copyText } from '../shared/clipboard';

const maxShortcuts = 60;

type ShortcutActions = {
	navigate: (url: string) => void;
	newTab: (url: string) => void;
	edit: (index: number) => void;
	notice: (message: string) => void;
};

type ShortcutItem = {
	title: string;
	url: string;
};

export function readShortcuts(): ShortcutItem[] {
	const stored = list('shortcuts', defaultShortcuts);
	const migrated = migrateShortcuts(stored);
	if (migrated !== stored) {
		try {
			save('shortcuts', migrated);
		} catch {}
	}
	return migrated;
}

const [pages, setPages] = createSignal<ShortcutItem[]>([]);
const [tileIcons, setTileIcons] = createSignal<Record<string, string>>({});
const [darkIcons, setDarkIcons] = createSignal<Record<string, boolean>>({});
let suppressShortcutClick = false;

const requestedIcons = new Map<string, string>();
let renderedTiles: string | undefined;

function applyIcon(url: string, source: string): void {
	if (!url || requestedIcons.get(url) === source) return;
	requestedIcons.set(url, source);
	const image = new Image();
	image.src = source;
	void image.decode().then(
		() => {
			if (requestedIcons.get(url) !== source) return;
			setTileIcons((current) => ({ ...current, [url]: source }));
			void iconIsDark(image).then((dark) => {
				setDarkIcons((current) => ({ ...current, [url]: dark }));
			});
		},
		() => {
			if (requestedIcons.get(url) === source) requestedIcons.delete(url);
		},
	);
}

export function refreshShortcuts(): void {
	dismissContextMenu();
	const stored = readShortcuts();
	const next = stored.slice(0, maxShortcuts);
	if (stored.length > next.length) {
		try {
			save('shortcuts', next);
		} catch {}
	}
	const reusable = renderedTiles === storage.tiles;
	renderedTiles = storage.tiles;
	setPages((current) => {
		const unused = reusable ? [...current] : [];
		return next.map((entry) => {
			const match = unused.findIndex(
				(item) => item.url === entry.url && item.title === entry.title,
			);
			return match < 0 ? { ...entry } : unused.splice(match, 1)[0];
		});
	});
	flush();
	refreshShortcutIcons();
}

export function focusShortcut(index: number): void {
	const next = document
		.getElementById('shortcuts')
		?.querySelectorAll<HTMLButtonElement>('.shortcut > button:first-child')[index];
	(next ?? document.getElementById('query')!).focus();
}

export function restoreShortcut(index: number, shortcut: ShortcutItem): void {
	const current = readShortcuts();
	const next = [...current];
	next.splice(Math.max(0, Math.min(index, next.length)), 0, shortcut);
	save('shortcuts', next);
	refreshShortcuts();
	focusShortcut(Math.min(index, next.length - 1));
}

function removeShortcut(index: number): void {
	const current = readShortcuts();
	const [removed] = current.splice(index, 1);
	save('shortcuts', current);
	refreshShortcuts();
	focusShortcut(index);
	if (removed) showUndoToast('Shortcut removed', () => restoreShortcut(index, removed));
}

export function moveShortcut(index: number, offset: -1 | 1): void {
	const current = readShortcuts();
	const target = index + offset;
	if (index < 0 || index >= current.length || target < 0 || target >= current.length) return;
	[current[index], current[target]] = [current[target], current[index]];
	save('shortcuts', current);
	refreshShortcuts();
	focusShortcut(target);
}

function reorderShortcut(from: number, to: number): void {
	const current = readShortcuts();
	if (from < 0 || from >= current.length) return;
	const target = Math.max(0, Math.min(to, current.length - 1));
	if (from === target) return;
	const [moved] = current.splice(from, 1);
	current.splice(target, 0, moved);
	save('shortcuts', current);
	refreshShortcuts();
}

export function refreshShortcutIcons(): void {
	const container = document.getElementById('shortcuts');
	if (!container) return;
	for (const wrap of container.querySelectorAll<HTMLElement>('.shortcut[data-url]')) {
		const url = wrap.dataset.url;
		if (!url || internalRoute(url)) continue;
		const source = cachedSiteIcon(url);
		if (source && wrap.querySelector('.tile')) applyIcon(url, source);
	}
}

function attachShortcutDrag(wrap: HTMLElement, props: ShortcutTileProps): void {
	wrap.addEventListener('pointerdown', (event) => {
		const { index, count } = props;
		if (event.button !== 0 || event.pointerType === 'touch') return;
		if (event.target instanceof Element && event.target.closest('.edit')) return;
		const startX = event.clientX;
		const startY = event.clientY;
		const container = document.getElementById('shortcuts');
		const tiles = () => [
			...(container?.querySelectorAll<HTMLElement>('.shortcut:not(.shortcut-add)') ?? []),
		];
		let dragging = false;
		let dropIndex = index;
		const onMove = (move: PointerEvent) => {
			if (!dragging) {
				if (Math.hypot(move.clientX - startX, move.clientY - startY) < 6) return;
				dragging = true;
				wrap.classList.add('dragging');
			}
			move.preventDefault();
			const all = tiles();
			let target = dropIndex;
			for (const [i, tile] of all.entries()) {
				const rect = tile.getBoundingClientRect();
				if (
					move.clientX >= rect.left &&
					move.clientX <= rect.right &&
					move.clientY >= rect.top &&
					move.clientY <= rect.bottom
				) {
					target = i;
					break;
				}
			}
			dropIndex = target;
			all.forEach((tile, i) =>
				tile.classList.toggle('drag-over', i === dropIndex && i !== index),
			);
		};
		const cleanup = () => {
			wrap.classList.remove('dragging');
			for (const tile of tiles()) tile.classList.remove('drag-over');
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onCancel);
		};
		const finish = (commit: boolean) => {
			const wasDragging = dragging;
			cleanup();
			if (!wasDragging) return;
			suppressShortcutClick = true;
			setTimeout(() => {
				suppressShortcutClick = false;
			}, 0);
			if (commit && dropIndex !== index && dropIndex >= 0 && dropIndex < count) {
				reorderShortcut(index, dropIndex);
			}
		};
		const onUp = () => finish(true);
		const onCancel = () => finish(false);
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onCancel);
	});
}

type ShortcutTileProps = {
	item: ShortcutItem;
	index: number;
	count: number;
	isAdd?: boolean;
	actions: ShortcutActions;
};

function ShortcutTile(props: ShortcutTileProps): JSX.Element {
	let wrap!: HTMLDivElement;
	let tile!: HTMLSpanElement;
	const route = () => internalRoute(props.item.url);
	const fallbackIcon = () =>
		icon(route() ? routes[route()!].icon : props.item.url ? 'globe' : 'plus');
	const iconMarkup = () => {
		const source = tileIcons()[props.item.url];
		return source ? `<img alt="" src="${escapeHtml(source)}">` : fallbackIcon();
	};

	onSettled(() => {
		const url = props.item.url;
		if (!url) return;
		if (!route() && storage.tiles !== 'off') {
			scheduleSiteIcon(url, (source) => {
				if (tile.isConnected) applyIcon(url, source);
			});
		}
		attachShortcutDrag(wrap, props);
	});

	const launch = () => {
		if (suppressShortcutClick) return;
		if (!props.item.url) {
			if (props.isAdd && pages().length >= maxShortcuts) {
				props.actions.notice(`You can add up to ${maxShortcuts} shortcuts.`);
				return;
			}
			props.actions.edit(props.index);
		} else {
			props.actions.navigate(props.item.url);
		}
	};

	const openMenu = (event: MouseEvent) => {
		const url = props.item.url;
		showContextMenu(wrap, event, [
			{ label: 'Open', icon: 'external', action: () => props.actions.navigate(url) },
			{
				label: 'Open in new tab',
				icon: 'plus',
				action: () => props.actions.newTab(url),
			},
			{ label: 'Copy link', icon: 'copy', action: () => void copyText(url) },
			'separator',
			{
				label: 'Move left',
				icon: 'left',
				action: () => moveShortcut(props.index, -1),
				disabled: props.index <= 0,
			},
			{
				label: 'Move right',
				icon: 'right',
				action: () => moveShortcut(props.index, 1),
				disabled: props.index >= props.count - 1,
			},
			'separator',
			{
				label: 'Edit shortcut',
				icon: 'pencil',
				action: () => props.actions.edit(props.index),
			},
			{ label: 'Delete shortcut', icon: 'trash', action: () => removeShortcut(props.index) },
		]);
	};

	return (
		<div
			ref={(element) => {
				wrap = element;
			}}
			class={props.item.url ? 'shortcut' : 'shortcut shortcut-add'}
			data-url={props.item.url}
			onContextMenu={props.item.url ? openMenu : undefined}
		>
			<button type="button" title={props.item.title} onClick={launch}>
				<span
					ref={(element) => {
						tile = element;
					}}
					class={darkIcons()[props.item.url] ? 'tile dark-icon' : 'tile'}
					innerHTML={iconMarkup()}
				/>
				<span class="truncate">{props.item.title}</span>
			</button>
			{props.item.url ? (
				<button
					type="button"
					class="edit"
					title={'Edit ' + props.item.title}
					aria-label={'Edit ' + props.item.title}
					innerHTML={icon('more')}
					onClick={() => props.actions.edit(props.index)}
				/>
			) : null}
		</div>
	);
}

function Shortcuts(props: { actions: ShortcutActions }): JSX.Element {
	return (
		<>
			<For each={pages()}>
				{(item, index) => (
					<ShortcutTile
						item={item}
						index={index()}
						count={pages().length}
						actions={props.actions}
					/>
				)}
			</For>
			<ShortcutTile
				item={{ title: 'Add', url: '' }}
				index={pages().length}
				count={pages().length}
				isAdd
				actions={props.actions}
			/>
		</>
	);
}

export function mountShortcuts(host: HTMLElement, actions: ShortcutActions): () => void {
	return render(() => <Shortcuts actions={actions} />, host);
}
