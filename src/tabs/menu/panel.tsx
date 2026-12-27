import { For, Show, createSignal, flush, onSettled } from 'solid-js';
import { Portal, type JSX } from '@solidjs/web';
import { formatShortcutKeys } from '../../browser/keyboard';
import { icon } from '../../shared/icons';
import { filterTabEntries, formatRelativeTime, tabDomain } from './entries';
import {
	readTabMenuSections,
	writeTabMenuSections,
	type SectionKey,
	type TabMenuSections,
} from './sections';
import { TabMenuAction, TabMenuRow, TabMenuSection } from './views';

export type TabMenuEntry = {
	title: string;
	url: string;
	active?: boolean;
	icon: HTMLElement;
	select: () => void;
};

export type ClosedTabEntry = {
	title: string;
	url: string;
	closedAt: number;
	icon: HTMLElement;
	restore: () => void;
};

export type TabMenuOptions = {
	vertical: boolean;
	openTabs: () => TabMenuEntry[];
	recentlyClosed: () => ClosedTabEntry[];
	onToggleVertical: () => void;
	splitView?: boolean;
	onToggleSplitView?: () => void;
};

export type TabMenuPanelProps = {
	options: TabMenuOptions;
	onClose: () => void;
	onReady: (panel: HTMLElement) => void;
};

export function TabMenuPanel(props: TabMenuPanelProps): JSX.Element {
	const [query, setQuery] = createSignal('');
	const [expanded, setExpanded] = createSignal<TabMenuSections>(readTabMenuSections());
	const [revision, setRevision] = createSignal(0);
	let panel!: HTMLDivElement;
	let input!: HTMLInputElement;

	const hasQuery = () => query().trim().length > 0;
	const openEntries = () => {
		revision();
		return filterTabEntries(props.options.openTabs(), query());
	};
	const closedEntries = () => {
		revision();
		return filterTabEntries(props.options.recentlyClosed(), query());
	};

	const toggleSection = (key: SectionKey) => {
		setExpanded((current) => {
			const next = { ...current, [key]: !current[key] };
			writeTabMenuSections(next);
			return next;
		});
		setRevision((value) => value + 1);
		flush();
	};

	const toggleVertical = () => {
		props.onClose();
		props.options.onToggleVertical();
	};

	const toggleSplit = () => {
		props.onClose();
		props.options.onToggleSplitView?.();
	};

	const selectOpen = (entry: TabMenuEntry) => {
		props.onClose();
		entry.select();
	};

	const selectClosed = (entry: ClosedTabEntry) => {
		props.onClose();
		entry.restore();
	};

	const submitQuery = (event: KeyboardEvent) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		const firstOpen = filterTabEntries(props.options.openTabs(), input.value)[0];
		if (firstOpen) {
			props.onClose();
			firstOpen.select();
			return;
		}
		const firstClosed = filterTabEntries(props.options.recentlyClosed(), input.value)[0];
		if (firstClosed) {
			props.onClose();
			firstClosed.restore();
		}
	};

	onSettled(() => {
		props.onReady(panel);
	});

	return (
		<Portal mount={document.body}>
			<div
				class="popup chrome-popup tab-menu"
				role="menu"
				aria-label="Tab actions"
				ref={(element) => {
					panel = element;
				}}
			>
				<TabMenuAction
					label={
						props.options.vertical ? 'Turn off vertical tabs' : 'Turn on vertical tabs'
					}
					iconName={props.options.vertical ? 'sidebar-close' : 'sidebar-open'}
					onSelect={toggleVertical}
				/>
				<Show when={props.options.onToggleSplitView}>
					<TabMenuAction
						label={props.options.splitView ? 'Exit split view' : 'Open in split view'}
						iconName="split"
						onSelect={toggleSplit}
					/>
				</Show>
				<div class="popup-separator" role="separator" />
				<label class="tab-menu-search">
					<span class="popup-icon" aria-hidden="true" innerHTML={icon('search')} />
					<input
						type="search"
						class="tab-menu-search-input"
						placeholder="Search Tabs"
						aria-label="Search tabs"
						spellcheck="false"
						autocomplete="off"
						ref={(element) => {
							input = element;
						}}
						value={query()}
						onInput={(event) => {
							setQuery(event.currentTarget.value);
							setRevision((value) => value + 1);
							flush();
						}}
						onKeyDown={submitQuery}
					/>
					<kbd class="tab-menu-shortcut">
						{formatShortcutKeys(['Ctrl', 'Shift', 'A']).join('+')}
					</kbd>
				</label>
				<TabMenuSection
					sectionKey="open"
					title="Open Tabs"
					expanded={expanded().open}
					onToggle={() => toggleSection('open')}
				>
					<Show when={expanded().open || hasQuery()} fallback={null}>
						<Show
							when={openEntries().length}
							fallback={
								<p class="tab-menu-empty">
									{hasQuery() ? 'No matching tabs' : 'No open tabs'}
								</p>
							}
						>
							<For each={openEntries()}>
								{(entry) => (
									<TabMenuRow
										entryIcon={entry.icon}
										title={entry.title || entry.url}
										active={Boolean(entry.active)}
										onSelect={() => selectOpen(entry)}
									/>
								)}
							</For>
						</Show>
					</Show>
				</TabMenuSection>
				<TabMenuSection
					sectionKey="closed"
					title="Recently Closed"
					expanded={expanded().closed}
					onToggle={() => toggleSection('closed')}
				>
					<Show when={expanded().closed || hasQuery()} fallback={null}>
						<Show
							when={closedEntries().length}
							fallback={
								<p class="tab-menu-empty">
									{hasQuery() ? 'No matching tabs' : 'No recently closed tabs'}
								</p>
							}
						>
							<For each={closedEntries()}>
								{(entry) => {
									const relative = formatRelativeTime(entry.closedAt);
									const domain = tabDomain(entry.url);
									const meta = domain ? `${domain} ${relative}` : relative;
									return (
										<TabMenuRow
											entryIcon={entry.icon}
											title={entry.title || entry.url}
											active={false}
											meta={meta}
											onSelect={() => selectClosed(entry)}
										/>
									);
								}}
							</For>
						</Show>
					</Show>
				</TabMenuSection>
			</div>
		</Portal>
	);
}
