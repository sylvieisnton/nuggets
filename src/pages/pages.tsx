import { flush } from 'solid-js';
import { renderAbout } from './about';
import { renderAdblockPage } from '../adblock/adblock-page';
import { dismissContextMenu } from '../shared/context-menu';
import { renderCustomize } from '../appearance/customize-page/render';
import { disposeGames, renderGames } from '../games/games-page';
import { createLibrary } from '../library/library-page/controller';
import type { Library } from '../library/library-model';
import { createShell, SearchField, type NavigationState, type SectionHandler } from './shell';
import { internalUrl, routes as pages, type Route as InternalPage } from './routes';
import { renderSettings } from '../settings/settings-page';
import './pages.scss';
import '../library/bookmarks.scss';

type Actions = {
	open: (value: string) => void;
	newTab: (value: string) => void;
	changed: () => void;
	isPrivate?: () => boolean;
	onFrame?: (window: Window) => void;
};
type Navigation = {
	setActiveSection: (route: InternalPage, id: string) => void;
};
type RenderContext = {
	query: string;
	actions: Actions;
	refresh: () => void;
	navigation: Navigation;
	onDispose: (cleanup: () => void) => void;
};
type PageConfig = {
	tools?: boolean;
	render?: (results: HTMLElement, context: RenderContext) => SectionHandler | void;
	dispose?: (results: HTMLElement) => void;
};
const pageConfig: Record<InternalPage, PageConfig> = {
	bookmarks: { tools: true },
	history: { tools: true },
	downloads: { tools: true },
	games: {
		render: (results, { actions, navigation }) => {
			const handle = renderGames(results, actions, {
				onCategoryChange: (category) => navigation.setActiveSection('games', category),
				isPrivate: actions.isPrivate,
				onFrame: actions.onFrame,
			});
			return (category) => handle.selectCategory(category);
		},
		dispose: disposeGames,
	},
	customize: {
		render: (results, { actions, onDispose }) => {
			onDispose(renderCustomize(results, actions).dispose);
		},
	},
	adblock: {
		tools: true,
		render: (results, { query, onDispose }) => {
			onDispose(renderAdblockPage(results, query));
		},
	},
	settings: {
		tools: true,
		render: (results, { query, actions, refresh, onDispose }) => {
			onDispose(renderSettings(results, query, actions, refresh));
		},
	},
	about: {
		render: (results, { actions, onDispose }) => {
			onDispose(renderAbout(results, actions));
		},
	},
};

const navigationStates = new WeakMap<HTMLElement, NavigationState>();
const revealedOffsets = new WeakMap<Element, number>();
const sectionActivationOffset = 96;

function navigationState(container: HTMLElement): NavigationState {
	let state = navigationStates.get(container);
	if (!state) {
		state = { active: new Map(), syncActive: () => {} };
		navigationStates.set(container, state);
	}
	return state;
}

function findSectionCard(root: ParentNode, id: string): HTMLElement | undefined {
	return Array.from(root.querySelectorAll<HTMLElement>('.nuggets-page-card')).find(
		(card) => card.dataset.section === id,
	);
}

function revealSection(container: HTMLElement, id: string): void {
	const shell = container.querySelector<HTMLElement>('.nuggets-page-shell');
	if (!shell) return;
	const content = shell.querySelector<HTMLElement>('.nuggets-page-content');
	const scope = content ?? shell;
	let target = findSectionCard(scope, id);
	if (!target) {
		const search = shell.querySelector<HTMLInputElement>('input[type="search"]');
		if (search?.value) {
			search.value = '';
			search.dispatchEvent(new Event('input', { bubbles: true }));
		}
		target = findSectionCard(scope, id);
	}
	if (!target) return;
	if (!content) {
		target.scrollIntoView({ block: 'start' });
		return;
	}
	content.scrollTop = Math.max(
		0,
		content.scrollTop +
			target.getBoundingClientRect().top -
			content.getBoundingClientRect().top,
	);
	revealedOffsets.set(content, content.scrollTop);
}

function sectionInView(content: Element): string | undefined {
	const cards = Array.from(
		content.querySelectorAll<HTMLElement>('.nuggets-page-card[data-section]:not([hidden])'),
	);
	const atEnd =
		content.scrollTop > 0 &&
		content.scrollTop + content.clientHeight >= content.scrollHeight - 2;
	const limit = content.getBoundingClientRect().top + sectionActivationOffset;
	const passed = atEnd
		? cards
		: cards.filter((card) => card.getBoundingClientRect().top <= limit);
	return (passed.at(-1) ?? cards[0])?.dataset.section;
}

function followScroll(shell: HTMLElement, onSection: (id: string) => void): void {
	const content = shell.querySelector('.nuggets-page-content');
	content?.addEventListener(
		'scroll',
		() => {
			if (revealedOffsets.get(content) === content.scrollTop) return;
			revealedOffsets.delete(content);
			const id = sectionInView(content);
			if (id) onSection(id);
		},
		{ passive: true },
	);
}

function applySection(container: HTMLElement, route: InternalPage, id: string): void {
	const state = navigationStates.get(container);
	if (!state || state.page !== route) return;
	state.active.set(route, id);
	state.syncActive(route);
	if (route === 'games' || route === 'bookmarks') {
		state.sectionHandler?.(id);
		return;
	}
	revealSection(container, id);
}
const pageViews = new WeakMap<
	HTMLElement,
	{
		refresh: () => void;
		syncSidebar: () => void;
		syncSections: () => void;
		dispose?: () => void;
		unmount: () => void;
	}
>();
export function refreshPageContent(container: HTMLElement) {
	pageViews.get(container)?.refresh();
}

export function syncPageSidebar(container: HTMLElement): void {
	const view = pageViews.get(container);
	if (!view) return;
	view.syncSidebar();
	view.syncSections();
}

export function revealPageSection(container: HTMLElement, route: InternalPage, id: string): void {
	const state = navigationStates.get(container);
	if (!state || state.page !== route) return;
	revealSection(container, id);
}

export function clearPage(container: HTMLElement): void {
	dismissContextMenu();
	const view = pageViews.get(container);
	view?.dispose?.();
	view?.unmount();
	pageViews.delete(container);
	container.replaceChildren();
}

type EntryFocus = { url: string; selector: string };
function captureEntryFocus(results: HTMLElement): EntryFocus | undefined {
	const active = document.activeElement;
	if (!(active instanceof HTMLElement) || !results.contains(active)) return;
	const row = active.closest<HTMLElement>('.nuggets-page-entry');
	if (!row?.dataset.url) return;
	const label = active.getAttribute('aria-label');
	const className = active.classList[0];
	const selector = label
		? `button[aria-label="${CSS.escape(label)}"]`
		: className
			? `.${CSS.escape(className)}`
			: undefined;
	return selector ? { url: row.dataset.url, selector } : undefined;
}
function restoreEntryFocus(results: HTMLElement, focus: EntryFocus | undefined) {
	if (!focus) return;
	const row = Array.from(results.querySelectorAll<HTMLElement>('.nuggets-page-entry')).find(
		(entry) => entry.dataset.url === focus.url,
	);
	row?.querySelector<HTMLElement>(focus.selector)?.focus();
}

function selectSection(
	container: HTMLElement,
	page: InternalPage | undefined,
	actions: Actions,
	key: InternalPage,
	id: string,
): void {
	const state = navigationState(container);
	state.active.set(key, id);
	state.syncActive(key);
	if (page === key) {
		applySection(container, key, id);
		return;
	}
	state.pending = { route: key, id };
	actions.open(internalUrl(key));
	queueMicrotask(() => {
		const pending = state.pending;
		if (!pending || pending.route !== key || pending.id !== id) return;
		if (state.page !== key) return;
		state.pending = undefined;
		applySection(container, key, id);
	});
}

export function renderInvalidPage(
	container: HTMLElement,
	url: string,
	actions: Actions,
): HTMLElement {
	const state = navigationState(container);
	state.page = undefined;
	state.sectionHandler = undefined;
	clearPage(container);
	const shell = createShell(container, {
		page: undefined,
		title: 'Invalid URL',
		actions,
		state,
		selectSection: (key, id) => selectSection(container, undefined, actions, key, id),
		content: () => (
			<p class="nuggets-page-invalid-url">{`“${url}” is not a valid Nuggets URL.`}</p>
		),
	});
	shell.syncSidebar();
	let retired = false;
	const view = {
		refresh: () => {
			if (retired || pageViews.get(container) !== view) return;
			renderInvalidPage(container, url, actions);
		},
		syncSidebar: shell.syncSidebar,
		syncSections: shell.syncSections,
		dispose: () => {
			retired = true;
		},
		unmount: shell.unmount,
	};
	pageViews.set(container, view);
	return shell.results;
}

function isLibraryPage(page: InternalPage): page is Library {
	return page === 'bookmarks' || page === 'history' || page === 'downloads';
}

export function renderPage(
	container: HTMLElement,
	page: InternalPage,
	actions: Actions,
): HTMLElement {
	const info = pages[page];
	const config = pageConfig[page];
	const state = navigationState(container);
	state.page = page;
	let search: HTMLInputElement | undefined;
	const navigation: Navigation = {
		setActiveSection(route, id) {
			if (!id) return;
			state.active.set(route, id);
			state.syncActive(route);
		},
	};
	const library = isLibraryPage(page)
		? createLibrary({
				page,
				actions,
				state,
				shell: () => shell,
				searchInput: () => search!,
				refresh: () => refresh(),
				reveal: (id) => revealSection(container, id),
			})
		: undefined;
	const searchField = () => (
		<SearchField
			title={info.title}
			ref={(element) => (search = element)}
			onSearch={() => refresh()}
		/>
	);
	clearPage(container);
	const shell = createShell(container, {
		page,
		title: info.title,
		actions,
		state,
		selectSection: (key, id) => selectSection(container, page, actions, key, id),
		header: () => {
			if (library) return library.header(searchField());
			return config.tools ? <div class="nuggets-page-tools">{searchField()}</div> : undefined;
		},
		content: library?.content,
		onDropFile: page === 'bookmarks' ? library?.importFile : undefined,
	});
	const results = shell.results;
	if (page !== 'games' && page !== 'bookmarks') {
		followScroll(shell.root, (id) => navigation.setActiveSection(page, id));
	}
	let retired = false;
	let renderCleanup: (() => void) | undefined;

	function cleanupRender() {
		const cleanup = renderCleanup;
		renderCleanup = undefined;
		cleanup?.();
	}

	function refresh() {
		if (retired || pageViews.get(container) !== view) return;
		dismissContextMenu(true);
		shell.syncSidebar();
		const query = search?.value.trim().toLowerCase() ?? '';
		const focused = captureEntryFocus(results);
		cleanupRender();
		try {
			if (config.render) {
				results.replaceChildren();
				const handler = config.render(results, {
					query,
					actions,
					refresh,
					navigation,
					onDispose: (cleanup) => {
						renderCleanup = cleanup;
					},
				});
				state.sectionHandler = handler ?? undefined;
				return;
			}
			state.sectionHandler = undefined;
			library?.refresh(query);
		} finally {
			flush();
			restoreEntryFocus(results, focused);
		}
	}

	const disposePage = config.dispose;
	const view = {
		refresh,
		syncSidebar: shell.syncSidebar,
		syncSections: shell.syncSections,
		dispose: () => {
			retired = true;
			disposePage?.(results);
			cleanupRender();
		},
		unmount: shell.unmount,
	};
	pageViews.set(container, view);
	refresh();
	return results;
}
