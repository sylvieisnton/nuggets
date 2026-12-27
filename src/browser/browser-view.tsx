import { For, onSettled, createMemo, createSignal, flush } from 'solid-js';
import { Portal, render, type JSX } from '@solidjs/web';
import { icon } from '../shared/icons';

export type TabPartRefs = {
	button: HTMLButtonElement;
	icon: HTMLElement;
	title: HTMLElement;
	privateIcon: HTMLElement;
	audioButton: HTMLElement;
	sleepIcon: HTMLElement;
	closeButton: HTMLElement;
};

export type TabVisual = {
	tabId: string;
	pinned: boolean;
	private: boolean;
	loading: boolean;
	muted: boolean;
	playing: boolean;
	sleeping: boolean;
	active: boolean;
	splitPane: 0 | 1 | undefined;
	splitCurrent: boolean;
	grouped: boolean;
	groupColor?: string;
	groupId?: string;
	groupHidden: boolean;
	title: string;
	label: string;
	audioSymbol: 'volume' | 'volume-x';
	audioLabel: string;
};

export type GroupVisual = {
	id: string;
	name: string;
	colorValue: string;
	count: number;
	collapsed: boolean;
	active: boolean;
	ariaLabel: string;
	title: string;
};

export type TabStripCallbacks<T> = {
	items: () => readonly T[];
	isGroup: (item: T) => boolean;
	tab: (item: T) => TabVisual;
	group: (item: T) => GroupVisual;
	attach: (item: T, refs: TabPartRefs) => void;
	onTabPointerDown: (item: T, event: PointerEvent) => void;
	onTabClick: (item: T, event: MouseEvent) => void;
	onTabAuxClick: (item: T, event: MouseEvent) => void;
	onTabDblClick: (item: T, event: MouseEvent) => void;
	onTabContextMenu: (item: T, event: MouseEvent) => void;
	onTabKeyDown: (item: T, event: KeyboardEvent) => void;
	onGroupClick: (item: T, event: MouseEvent) => void;
	onGroupContextMenu: (item: T, event: MouseEvent) => void;
	onGroupKeyDown: (item: T, event: KeyboardEvent) => void;
};

export type SplitEmptyVisual = {
	hidden: boolean;
	pane: 0 | 1 | undefined;
	label: string;
	ariaLabel: string | undefined;
};

type SplitEmptyCallbacks = {
	state: () => SplitEmptyVisual;
	onFocus: () => void;
};

const [revision, setRevision] = createSignal(0);

export function refreshBrowserView(): void {
	setRevision((value) => value + 1);
	flush();
}

function TabItem<T>(props: { item: T; source: TabStripCallbacks<T> }): JSX.Element {
	let button!: HTMLButtonElement;
	let iconElement!: HTMLSpanElement;
	let titleElement!: HTMLSpanElement;
	let privateIcon!: HTMLSpanElement;
	let audioButton!: HTMLSpanElement;
	let sleepIcon!: HTMLSpanElement;
	let closeButton!: HTMLSpanElement;
	const state = createMemo(() => {
		revision();
		return props.source.tab(props.item);
	});

	onSettled(() => {
		props.source.attach(props.item, {
			button,
			icon: iconElement,
			title: titleElement,
			privateIcon,
			audioButton,
			sleepIcon,
			closeButton,
		});
	});

	return (
		<button
			type="button"
			role="tab"
			ref={(element) => {
				button = element;
			}}
			class={[
				'tab',
				{
					pinned: state().pinned,
					loading: state().loading,
					muted: state().muted,
					playing: state().playing,
					sleeping: state().sleeping,
					private: state().private,
					grouped: state().grouped,
					'group-hidden': state().groupHidden,
					active: state().active,
					'split-pane': state().splitPane !== undefined,
					'split-first': state().splitPane === 0,
					'split-second': state().splitPane === 1,
					'split-current': state().splitCurrent,
				},
			]}
			hidden={state().groupHidden}
			data-tab-id={state().tabId}
			data-private={state().private ? 'true' : 'false'}
			data-group={state().groupId}
			data-split-pane={
				state().splitPane === undefined ? undefined : String(state().splitPane)
			}
			aria-selected={state().active ? 'true' : 'false'}
			tabindex={state().active ? 0 : -1}
			title={state().label}
			aria-label={state().label}
			style={state().groupColor ? { '--group-color': state().groupColor } : undefined}
			onPointerDown={(event) => props.source.onTabPointerDown(props.item, event)}
			onClick={(event) => props.source.onTabClick(props.item, event)}
			onAuxClick={(event) => props.source.onTabAuxClick(props.item, event)}
			onDblClick={(event) => props.source.onTabDblClick(props.item, event)}
			onContextMenu={(event) => props.source.onTabContextMenu(props.item, event)}
			onKeyDown={(event) => props.source.onTabKeyDown(props.item, event)}
		>
			<span
				class="tab-icon"
				aria-hidden="true"
				ref={(element) => {
					iconElement = element;
				}}
			/>
			<span
				class="tab-title"
				ref={(element) => {
					titleElement = element;
				}}
			>
				{state().title}
			</span>
			<span
				class="tab-private"
				aria-hidden="true"
				innerHTML={icon('eye-off')}
				ref={(element) => {
					privateIcon = element;
				}}
			/>
			<span
				class="tab-mute"
				role="button"
				title={state().audioLabel}
				aria-label={state().audioLabel}
				data-symbol={state().audioSymbol}
				innerHTML={icon(state().audioSymbol)}
				ref={(element) => {
					audioButton = element;
				}}
			/>
			<span
				class="tab-sleep"
				aria-hidden="true"
				title="Sleeping"
				innerHTML={icon('moon')}
				ref={(element) => {
					sleepIcon = element;
				}}
			/>
			<span
				class="tab-close"
				aria-hidden="true"
				title="Close tab"
				innerHTML={icon('x')}
				ref={(element) => {
					closeButton = element;
				}}
			/>
		</button>
	);
}

function GroupItem<T>(props: { item: T; source: TabStripCallbacks<T> }): JSX.Element {
	const state = createMemo(() => {
		revision();
		return props.source.group(props.item);
	});
	return (
		<button
			type="button"
			class={['tab-group-header', { active: state().active }]}
			data-group-id={state().id}
			aria-expanded={state().collapsed ? 'false' : 'true'}
			aria-label={state().ariaLabel}
			title={state().title}
			style={{ '--group-color': state().colorValue }}
			onClick={(event) => props.source.onGroupClick(props.item, event)}
			onContextMenu={(event) => props.source.onGroupContextMenu(props.item, event)}
			onKeyDown={(event) => props.source.onGroupKeyDown(props.item, event)}
		>
			<span class="tab-group-dot" aria-hidden="true" />
			<span class="tab-group-name">{state().name}</span>
			<span class="tab-group-count">{state().count}</span>
			<span class="tab-group-chevron" aria-hidden="true" innerHTML={icon('down')} />
		</button>
	);
}

function TabStrip<T>(props: { source: TabStripCallbacks<T> }): JSX.Element {
	const items = () => {
		revision();
		return props.source.items();
	};
	return (
		<For each={items()}>
			{(item) =>
				props.source.isGroup(item) ? (
					<GroupItem item={item} source={props.source} />
				) : (
					<TabItem item={item} source={props.source} />
				)
			}
		</For>
	);
}

function SplitEmpty(props: { source: SplitEmptyCallbacks }): JSX.Element {
	const state = createMemo(() => {
		revision();
		return props.source.state();
	});
	return (
		<button
			type="button"
			id="split-empty"
			class="split-empty"
			hidden={state().hidden}
			data-split-pane={state().pane === undefined ? undefined : String(state().pane)}
			aria-label={state().ariaLabel}
			onPointerDown={() => props.source.onFocus()}
			onClick={() => props.source.onFocus()}
		>
			<span class="split-empty-icon" aria-hidden="true" innerHTML={icon('window')} />
			<span class="split-empty-label">{state().label}</span>
			<span class="split-empty-hint">Click to focus</span>
		</button>
	);
}

function PrivateNotice(props: { message: string; private: () => boolean }): JSX.Element {
	const hidden = () => {
		revision();
		return !props.private();
	};
	return (
		<div id="private-notice" class="private-notice" role="status" hidden={hidden()}>
			<span aria-hidden="true" innerHTML={icon('eye-off')} />
			<strong>Private tab:</strong>
			<span>{props.message}</span>
		</div>
	);
}

export function mountTabStrip<T>(host: HTMLElement, source: TabStripCallbacks<T>): () => void {
	return render(() => <TabStrip source={source} />, host);
}

export function mountSplitEmpty(host: HTMLElement, source: SplitEmptyCallbacks): () => void {
	const marker = document.createElement('div');
	return render(
		() => (
			<Portal mount={host}>
				<SplitEmpty source={source} />
			</Portal>
		),
		marker,
	);
}

export function mountPrivateNotice(
	header: HTMLElement,
	message: string,
	isPrivate: () => boolean,
): () => void {
	const marker = document.createElement('div');
	const dispose = render(
		() => (
			<Portal mount={header}>
				<PrivateNotice message={message} private={isPrivate} />
			</Portal>
		),
		marker,
	);
	const notice = header.querySelector('#private-notice');
	const bookmarkBar = header.querySelector('#bookmark-bar');
	if (notice && bookmarkBar) header.insertBefore(notice, bookmarkBar);
	return dispose;
}
