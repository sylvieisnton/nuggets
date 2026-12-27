import { For, Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { icon } from '../../shared/icons';
import { iconIsDark, scheduleSiteIcon } from '../../shared/site-icons';
import type { Bookmark } from '../bookmarks';
import type { BookmarkBarController, OverflowContent } from './types';

export function createSymbolNode(html: string): Element {
	const template = document.createElement('template');
	template.innerHTML = html;
	const element = template.content.firstElementChild!;
	element.setAttribute('aria-hidden', 'true');
	return element;
}

type BarButtonProps = {
	label: string;
	symbol?: string;
	type?: 'button' | 'submit';
	role?: 'menuitem';
	class?: string;
	style?: JSX.CSSProperties;
	ariaCurrent?: 'true';
	onClick?: () => void;
};

export function BarButton(props: BarButtonProps): JSX.Element {
	let element!: HTMLButtonElement;
	let symbolNode: Element | undefined;
	createEffect(
		() => props.symbol,
		(symbol) => {
			symbolNode?.remove();
			symbolNode = symbol ? createSymbolNode(symbol) : undefined;
			if (symbolNode) element.insertBefore(symbolNode, element.firstChild);
		},
	);
	return (
		<button
			ref={(node) => {
				element = node;
			}}
			type={props.type ?? 'button'}
			class={props.class}
			role={props.role}
			style={props.style}
			aria-current={props.ariaCurrent}
			onClick={() => props.onClick?.()}
		>
			<span class="bb-label">{props.label}</span>
		</button>
	);
}

function EntryIcon(props: { bookmark: Bookmark }): JSX.Element {
	const [source, setSource] = createSignal<string>();
	const [failed, setFailed] = createSignal(false);
	const [dark, setDark] = createSignal(false);
	let image: HTMLImageElement | undefined;
	let disposed = false;
	const direct = createMemo(() => {
		const data = props.bookmark.favicon;
		return typeof data === 'string' && /^data:image\/png[;,]/i.test(data) ? data : undefined;
	});
	const display = createMemo(() => (failed() ? undefined : (direct() ?? source())));
	const markDark = (target: HTMLImageElement | string) => {
		void iconIsDark(target).then((isDark) => {
			if (disposed || failed()) return;
			if (typeof target !== 'string' && !target.isConnected) return;
			setDark(isDark);
		});
	};
	onSettled(() => {
		if (direct() === undefined) {
			scheduleSiteIcon(props.bookmark.url, (resolved) => {
				if (disposed) return;
				setSource(resolved);
			});
		}
		return () => {
			disposed = true;
		};
	});
	return (
		<Show when={display()} fallback={createSymbolNode(icon('globe'))}>
			{(src) => (
				<img
					ref={(element) => {
						image = element;
						element.draggable = false;
					}}
					alt=""
					class={dark() ? 'dark-icon' : undefined}
					onLoad={() => {
						if (image) markDark(image);
					}}
					onError={() => setFailed(true)}
					src={src()}
				/>
			)}
		</Show>
	);
}

export function EntryButton(props: {
	bookmark: Bookmark;
	index: number;
	controller: BookmarkBarController;
	hidden?: boolean;
	inOverflow?: boolean;
}): JSX.Element {
	const tooltip = () => {
		const bookmark = props.bookmark;
		const lines = bookmark.title ? [bookmark.title, bookmark.url] : [bookmark.url];
		if (bookmark.folder) lines.push(`Folder: ${bookmark.folder}`);
		return lines.join('\n');
	};
	return (
		<button
			type="button"
			class="bb-entry"
			hidden={props.hidden}
			title={tooltip()}
			onMouseDown={(event) => {
				if (event.button === 1) event.preventDefault();
			}}
			onAuxClick={(event) => {
				if (event.button !== 1) return;
				event.preventDefault();
				props.controller.close(true);
				props.controller.actions.newTab(props.bookmark.url);
			}}
			onContextMenu={(event) => {
				event.preventDefault();
				const anchor = props.inOverflow
					? props.controller.refs.overflow!
					: event.currentTarget;
				const point =
					event.clientX || event.clientY
						? { x: event.clientX, y: event.clientY }
						: undefined;
				props.controller.showBookmarkActions(props.index, props.bookmark, anchor, point);
			}}
			onClick={() => props.controller.openBookmark(props.bookmark)}
		>
			<EntryIcon bookmark={props.bookmark} />
			<span class="bb-label">{props.bookmark.title || props.bookmark.url}</span>
		</button>
	);
}

export function OverflowList(props: {
	content: OverflowContent;
	controller: BookmarkBarController;
}): JSX.Element {
	return (
		<For each={props.content.entries}>
			{(entry) => (
				<EntryButton
					bookmark={entry.bookmark}
					index={entry.index}
					controller={props.controller}
					inOverflow={true}
				/>
			)}
		</For>
	);
}
