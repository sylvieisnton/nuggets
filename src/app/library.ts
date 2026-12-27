import { currentPage, navigate, newTab, openInternal } from '../browser/browser';
import { updateLibraryEntryIcon } from '../library/library-page/controller';
import { renderBookmarkBar } from '../library/bookmark-bar';
import { refreshPageContent } from '../pages/pages';
import { outerPageTitle } from '../pages/title';
import { internalRoute, isInternalUrl } from '../pages/routes';
import { setControlLabel } from '../shared/utils';
import { captureIcon } from '../shared/site-icons';
import {
	readEntries as list,
	storage,
	writeEntries as save,
	type Entry as Page,
} from '../shared/storage';
import { notice } from '../shared/toast';
import { showUndoToast } from '../shared/undo-toast';
import { activeTabIsPrivate } from '../tabs/private';
import { $ } from './dom';
import { historyLimit } from '../library/history-undo';

type LibraryOptions = {
	synchronize: () => void;
	refreshPage: (force?: boolean, focusOnly?: boolean) => void;
	activeInternalHost: () => HTMLElement | undefined;
	activePageResults: () => HTMLElement | undefined;
	setBarVisible: (visible: boolean) => void;
};

type Library = {
	refreshBar: () => void;
	syncStar: () => void;
	syncPageTitle: () => void;
	toggleBookmark: (page: Page, image: HTMLImageElement | null) => void;
	bindStar: () => void;
	bindFaviconEvents: () => void;
	bindVisit: () => void;
	bindPageTitle: () => void;
	bindNavigationButtons: () => void;
};

export function createLibrary(options: LibraryOptions): Library {
	const { synchronize, refreshPage, activeInternalHost, activePageResults, setBarVisible } =
		options;

	function isInternalAddress(url: string): boolean {
		return isInternalUrl(url);
	}
	function syncStar() {
		const { url } = currentPage();
		const saved = list('bookmarks').some((p) => p.url === url);
		const star = $('star');
		star.classList.toggle('saved', saved);
		setControlLabel(
			star,
			saved
				? 'Remove bookmark'
				: url && !isInternalAddress(url)
					? 'Bookmark page'
					: 'View bookmarks',
		);
	}
	function toggleBookmark(page: Page, image: HTMLImageElement | null) {
		const pages = list('bookmarks');
		const index = pages.findIndex((p) => p.url === page.url);
		const add = index === -1;
		if (add) {
			save('bookmarks', [
				{
					...page,
					time: Date.now(),
					favicon: captureIcon(image),
				},
				...pages.filter((p) => p.url !== page.url),
			]);
			refreshBar();
			notice('Bookmark added');
		} else {
			const removed = pages[index];
			save(
				'bookmarks',
				pages.filter((p) => p.url !== page.url),
			);
			refreshBar();
			showUndoToast('Bookmark removed', () => {
				const current = list('bookmarks');
				if (current.some((p) => p.url === removed.url)) return;
				const next = [...current];
				next.splice(Math.max(0, Math.min(index, next.length)), 0, removed);
				save('bookmarks', next);
				refreshBar();
				syncStar();
				if (internalRoute(currentPage().url) === 'bookmarks') refreshPage();
			});
		}
		syncStar();
	}
	function refreshBar() {
		renderBookmarkBar($('bookmark-bar'), {
			open(value) {
				const route = internalRoute(value);
				if (route) openInternal(route);
				else navigate(value);
			},
			newTab: (value) => newTab(value, { private: activeTabIsPrivate() }),
			changed() {
				synchronize();
				if (internalRoute(currentPage().url) === 'bookmarks') refreshPage();
			},
			hideBar() {
				setBarVisible(false);
			},
			notice,
		});
	}
	function updateEntryIcon(url: string, favicon?: string) {
		if (internalRoute(currentPage().url) !== 'history') return;
		const results = activePageResults();
		if (results) updateLibraryEntryIcon(results, url, favicon);
	}
	function syncPageTitle() {
		const { url, title } = currentPage();
		const isPrivate = activeTabIsPrivate();
		document.title = outerPageTitle(title, isPrivate);
		if (isPrivate) return;
		if (!url || url === title) return;
		for (const key of ['history', 'bookmarks']) {
			const pages = list(key);
			const entry = pages.find((page) => page.url === url && page.title === url);
			if (!entry) continue;
			entry.title = title;
			save(key, pages);
			if (key === 'bookmarks') refreshBar();
		}
	}

	function bindStar() {
		$('star').onclick = () => {
			const page = currentPage();
			if (!page.url || isInternalAddress(page.url)) return openInternal('bookmarks');
			toggleBookmark(
				page,
				document.querySelector<HTMLImageElement>('.tab.active .tab-icon img'),
			);
		};
	}

	function bindFaviconEvents() {
		window.addEventListener('favicon', (e) => {
			const detail = (e as CustomEvent<{ url: string; favicon?: string; visitTime?: number }>)
				.detail;
			if (detail.favicon !== undefined) return;
			const history = list('history');
			const visit = history.find((entry) => entry.url === detail.url);
			if (
				!visit ||
				visit.favicon === undefined ||
				(detail.visitTime !== undefined && visit.time !== detail.visitTime)
			)
				return;
			delete visit.favicon;
			try {
				save('history', history);
				updateEntryIcon(detail.url);
			} catch {}
		});
		$('tabs').addEventListener(
			'load',
			(event) => {
				if (!(event.target instanceof HTMLImageElement)) return;
				if (event.target.closest('.tab.private')) return;
				const url = event.target.dataset.url;
				const favicon = url && captureIcon(event.target);
				if (!url || !favicon) return;
				const bookmarks = list('bookmarks');
				const bookmark = bookmarks.find((entry) => entry.url === url);
				if (bookmark && !bookmark.favicon) {
					bookmark.favicon = favicon;
					try {
						save('bookmarks', bookmarks);
						const panel = $('bookmark-bar').querySelector<HTMLElement>('.bb-panel');
						if (panel?.matches(':popover-open')) {
							const onPanelToggle = () => {
								if (panel.matches(':popover-open')) return;
								panel.removeEventListener('toggle', onPanelToggle);
								refreshBar();
							};
							panel.addEventListener('toggle', onPanelToggle);
						} else refreshBar();
					} catch {}
				}
				const visitTime = Number(event.target.dataset.visit) || 0;
				const history = list('history');
				const visit = history.find((entry) => entry.url === url);
				if (
					visit &&
					visit.favicon !== favicon &&
					(!visitTime || visit.time === undefined || visit.time === visitTime)
				) {
					visit.favicon = favicon;
					try {
						save('history', history);
						updateEntryIcon(url, favicon);
					} catch {}
				}
			},
			true,
		);
	}

	function bindVisit() {
		window.addEventListener('visit', (e) => {
			const page: Page = (e as CustomEvent).detail;
			if (storage.record === 'off') return;
			const history = list('history');
			const previous = history.find((entry) => entry.url === page.url);
			const favicon = page.favicon ?? previous?.favicon;
			const rest = history.filter((p) => p.url !== page.url);
			const entry = { ...page, time: page.time ?? Date.now(), favicon };
			try {
				save('history', [entry, ...rest].slice(0, historyLimit));
			} catch {
				try {
					save(
						'history',
						[{ ...entry, favicon: undefined }, ...rest].slice(0, historyLimit),
					);
				} catch {
					return;
				}
			}
			const container = activeInternalHost();
			if (container && internalRoute(currentPage().url) === 'history')
				refreshPageContent(container);
		});
	}

	function bindPageTitle() {
		window.addEventListener('pagetitle', syncPageTitle);
	}

	function bindNavigationButtons() {
		$('bookmarks').onclick = () => openInternal('bookmarks');
		$('history').onclick = () => openInternal('history');
	}

	return {
		refreshBar,
		syncStar,
		syncPageTitle,
		toggleBookmark,
		bindStar,
		bindFaviconEvents,
		bindVisit,
		bindPageTitle,
		bindNavigationButtons,
	};
}
