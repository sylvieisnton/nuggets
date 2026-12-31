import { For, createSignal, flush, runWithOwner } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import { pageSidebarKey, readPageSidebar, writePageSidebar } from './sidebar';
import { Glyph } from './ui';
import { NavSection } from './nav';
import { bundledAsset } from '../shared/bundled-asset';
import { storage } from '../shared/storage';
import {
	dropActiveClass,
	expandedNavSections,
	sectionSignature,
	sectionsFor,
	type DialogView,
	type Shell,
	type ShellOptions,
} from './shell-model';
import type { PageSection } from './sections';
import { routeKeys, type Route as InternalPage } from './routes';

export type {
	DialogView,
	NavigationState,
	SectionHandler,
	Shell,
	ShellOptions,
} from './shell-model';

export function SearchField(props: {
	title: string;
	ref: (input: HTMLInputElement) => void;
	onSearch: () => void;
}) {
	const placeholder = () => `Search ${props.title.toLowerCase()}`;
	return (
		<label class="nuggets-page-search">
			<Glyph name="search" />
			<input
				ref={(element) => {
					props.ref(element);
					element.addEventListener('input', () => props.onSearch());
				}}
				type="search"
				placeholder={placeholder()}
				aria-label={placeholder()}
				spellcheck="false"
			/>
		</label>
	);
}

export function createShell(container: HTMLElement, options: ShellOptions): Shell {
	const { page, state } = options;
	const signatures = new Map<InternalPage, string>();
	const prepare = (key: InternalPage, sections: readonly PageSection[]) => {
		signatures.set(key, sectionSignature(sections));
		if (!sections.length) return;
		if (!state.active.has(key)) state.active.set(key, sections[0].id);
		if (page === key) expandedNavSections.add(key);
	};
	const sectionSignals = new Map(
		routeKeys.map((key) => {
			const initial = sectionsFor(key);
			prepare(key, initial);
			return [key, createSignal<PageSection[]>(initial, { ownedWrite: true })] as const;
		}),
	);

	const readPreference = () =>
		page
			? readPageSidebar(page)
			: storage[pageSidebarKey] === 'collapsed'
				? 'collapsed'
				: 'expanded';
	const writePreference = (preference: 'expanded' | 'collapsed') => {
		if (page) {
			writePageSidebar(page, preference);
			return;
		}
		try {
			storage[pageSidebarKey] = preference;
		} catch {}
	};

	let shownExpanded = readPreference() === 'expanded';
	const [sidebarExpanded, setSidebarExpanded] = createSignal(shownExpanded, { ownedWrite: true });
	const [expanded, setExpanded] = createSignal<ReadonlySet<InternalPage>>(
		new Set(expandedNavSections),
		{
			ownedWrite: true,
		},
	);
	const [active, setActive] = createSignal<ReadonlyMap<InternalPage, string>>(
		new Map(state.active),
		{
			ownedWrite: true,
		},
	);
	const [dialogs, setDialogs] = createSignal<readonly { view: DialogView }[]>([], {
		ownedWrite: true,
	});
	const [dropActive, setDropActive] = createSignal(false);

	let root!: HTMLElement;
	let nav!: HTMLDivElement;
	let results!: HTMLDivElement;
	let sidebarToggle!: HTMLButtonElement;

	state.syncActive = () => {
		setActive(new Map(state.active));
	};

	const showExpanded = (key: InternalPage) => {
		const next = new Set(expanded());
		if (expandedNavSections.has(key)) next.add(key);
		else next.delete(key);
		setExpanded(next);
		flush();
	};

	const toggleSection = (key: InternalPage) => {
		if (expanded().has(key)) expandedNavSections.delete(key);
		else expandedNavSections.add(key);
		showExpanded(key);
	};

	function syncSidebar(preference = readPreference()) {
		const next = preference === 'expanded';
		if (shownExpanded === next) return;
		const restoreFocus = !next && nav.contains(document.activeElement);
		shownExpanded = next;
		setSidebarExpanded(next);
		flush();
		if (restoreFocus) sidebarToggle.focus();
	}

	function syncSections() {
		for (const key of routeKeys) {
			const sections = sectionsFor(key);
			if (signatures.get(key) === sectionSignature(sections)) continue;
			const wrapper = nav.querySelector<HTMLElement>(
				`.nuggets-page-nav-section[data-route="${key}"]`,
			)!;
			const toggle = wrapper.querySelector('.nuggets-page-nav-toggle');
			const children = wrapper.querySelector('.nuggets-page-nav-children');
			const current =
				document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
			const inChildren = Boolean(current && children?.contains(current));
			const inToggle = Boolean(current && toggle?.contains(current));
			const focused = inChildren
				? current?.closest<HTMLElement>('.nuggets-page-nav-subitem')?.dataset.section
				: undefined;
			prepare(key, sections);
			sectionSignals.get(key)![1](sections);
			setActive(new Map(state.active));
			showExpanded(key);
			if (!sections.length) {
				if (inChildren || inToggle) {
					wrapper.querySelector<HTMLButtonElement>('.nuggets-page-nav-item')?.focus();
				}
			} else if (focused !== undefined) {
				const items = Array.from(
					wrapper.querySelectorAll<HTMLButtonElement>('.nuggets-page-nav-subitem'),
				);
				const match = items.find((item) => item.dataset.section === focused) ?? items[0];
				match?.focus({ preventScroll: true });
			}
		}
	}

	const hasFiles = (event: DragEvent) =>
		Array.from(event.dataTransfer?.types ?? []).includes('Files');
	const highlight = (value: boolean) => {
		if (!options.onDropFile) return;
		setDropActive(value);
		flush();
	};

	function PageShell(): JSX.Element {
		const header = options.header?.();
		const content = options.content?.();
		const toggleLabel = () => `${sidebarExpanded() ? 'Hide' : 'Show'} navigation`;
		return (
			<section
				ref={(element) => {
					root = element;
				}}
				class={[
					'nuggets-page-shell',
					{
						'nuggets-page-shell-sidebar-collapsed': !sidebarExpanded(),
						[dropActiveClass]: dropActive(),
					},
				]}
				data-page={page ?? 'invalid'}
				aria-label={`Nuggets ${options.title}`}
				onDragEnter={(event) => {
					if (!options.onDropFile || !hasFiles(event)) return;
					event.preventDefault();
					highlight(true);
					const disclosure = results.querySelector<HTMLDetailsElement>(
						'.nuggets-page-disclosure',
					);
					if (disclosure) disclosure.open = true;
				}}
				onDragOver={(event) => {
					if (!options.onDropFile || !hasFiles(event)) return;
					event.preventDefault();
					if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
					highlight(true);
				}}
				onDragLeave={(event) => {
					const next = event.relatedTarget;
					if (!(next instanceof Node) || !root.contains(next)) highlight(false);
				}}
				onDrop={(event) => {
					if (!options.onDropFile || !hasFiles(event)) return;
					event.preventDefault();
					highlight(false);
					const file = event.dataTransfer?.files?.[0];
					if (file) options.onDropFile(file);
				}}
			>
				<aside class="nuggets-page-sidebar" hidden={!sidebarExpanded()}>
					<div class="nuggets-page-brand">
						<img src={bundledAsset('/nuggets.png')} alt="" />
						<span>Nuggets</span>
					</div>
					<div
						ref={(element) => {
							nav = element;
						}}
						class="nuggets-page-nav"
						id="nuggets-page-navigation"
						role="navigation"
						aria-label="Nuggets pages"
						hidden={!sidebarExpanded()}
					>
						<For each={routeKeys}>
							{(key) => (
								<NavSection
									route={key}
									page={page}
									actions={options.actions}
									sections={sectionSignals.get(key)![0]()}
									expanded={expanded().has(key)}
									active={active().get(key)}
									onToggle={() => toggleSection(key)}
									onSelect={(id) => options.selectSection(key, id)}
								/>
							)}
						</For>
					</div>
				</aside>
				<div class="nuggets-page-content">
					<div class="nuggets-page-inner">
						<div class="nuggets-page-intro">
							<h1 class="nuggets-page-title">{options.title}</h1>
							<button
								ref={(element) => {
									sidebarToggle = element;
								}}
								type="button"
								class="nuggets-page-sidebar-toggle"
								aria-controls="nuggets-page-navigation"
								aria-expanded={sidebarExpanded() ? 'true' : 'false'}
								aria-label={toggleLabel()}
								title={toggleLabel()}
								onClick={(event) => {
									const preference = sidebarExpanded() ? 'collapsed' : 'expanded';
									writePreference(preference);
									syncSidebar(preference);
									if (preference === 'expanded' && event.detail === 0)
										nav.querySelector('button')?.focus();
								}}
							>
								<Glyph name={sidebarExpanded() ? 'x' : 'navigation'} />
								{toggleLabel()}
							</button>
						</div>
						{header}
						<div
							ref={(element) => {
								results = element;
							}}
							class="nuggets-page-results"
						>
							{content}
						</div>
					</div>
				</div>
				<For each={dialogs()}>
					{(entry) =>
						entry.view(() =>
							setDialogs((open) => open.filter((other) => other !== entry)),
						)
					}
				</For>
			</section>
		);
	}

	const unmount = runWithOwner(null, () => render(() => <PageShell />, container));

	return {
		get root() {
			return root;
		},
		get results() {
			return results;
		},
		syncSidebar: () => syncSidebar(),
		syncSections,
		openDialog(view) {
			setDialogs((open) => [...open, { view }]);
			flush();
		},
		unmount,
	};
}
