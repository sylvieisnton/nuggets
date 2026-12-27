import { storage } from '../../shared/storage';
import {
	clampSplitRatio,
	defaultSplitRatio,
	formatSplitRatio,
	parseSplitLayout,
	parseSplitRatio,
	splitGap,
	splitLayout,
	splitLayoutKey,
	splitRatioForKey,
	splitRatioFromPointer,
	splitRatioKey,
	splitRatioPercent,
	toggledSplitPreference,
	type SplitLayout,
} from '../../tabs/split';
import { mountSplitEmpty, refreshBrowserView, type SplitEmptyVisual } from '../browser-view';
import { activeMainElement } from './dom';
import { currentPair, paneOf, splitPeerOf } from './splits';
import { browserState, displayed, type Tab } from './state';

let focusInSplit: (tab: Tab) => void = () => {};

function splitEmptyVisual(): SplitEmptyVisual {
	const { active } = browserState;
	if (!currentPair() || !active)
		return { hidden: true, pane: undefined, label: 'New Tab', ariaLabel: undefined };
	const peer = splitPeerOf(active);
	if (!peer || displayed(peer).url) {
		return { hidden: true, pane: undefined, label: 'New Tab', ariaLabel: undefined };
	}
	const title = displayed(peer).title || 'New Tab';
	return {
		hidden: false,
		pane: paneOf(peer) ?? 1,
		label: title,
		ariaLabel: `Focus ${title}`,
	};
}

function ensureSplitEmpty(): void {
	if (browserState.splitEmptyMounted) return;
	const main = activeMainElement();
	if (!main) return;
	browserState.splitEmptyMounted = true;
	mountSplitEmpty(main, {
		state: splitEmptyVisual,
		onFocus: () => {
			const peer = browserState.splitPlaceholderPeer;
			if (peer) focusInSplit(peer);
		},
	});
}

function paneLayout(width: number): SplitLayout {
	return browserState.splitPreference ?? splitLayout(width);
}

function rotateSplit(): void {
	const main = activeMainElement();
	if (!main) return;
	const width = main.clientWidth || window.innerWidth;
	browserState.splitPreference = toggledSplitPreference(paneLayout(width), width);
	try {
		if (browserState.splitPreference) storage[splitLayoutKey] = browserState.splitPreference;
		else delete storage[splitLayoutKey];
	} catch {}
	syncSplitLayout();
}

export function syncSplitLayout(): void {
	const main = activeMainElement();
	const { active, ui } = browserState;
	if (!ui || !active || !main) return;
	const divider = document.getElementById('split-divider');
	if (!currentPair()) {
		main.classList.remove('split-view');
		delete main.dataset.splitLayout;
		delete main.dataset.splitFocus;
		main.style.removeProperty('--split-ratio');
		delete document.body.dataset.splitLayout;
		if (divider) divider.hidden = true;
		browserState.splitPlaceholderPeer = undefined;
		ui.start.dataset.splitPane = '0';
		refreshBrowserView();
		return;
	}
	main.classList.add('split-view');
	const layout = paneLayout(main.clientWidth || window.innerWidth);
	main.dataset.splitLayout = layout;
	document.body.dataset.splitLayout = layout;
	const activePane = paneOf(active) ?? 0;
	main.dataset.splitFocus = String(activePane);
	main.style.setProperty('--split-ratio', String(browserState.splitRatio));
	if (divider) {
		divider.hidden = false;
		divider.setAttribute(
			'aria-orientation',
			layout === 'side-by-side' ? 'vertical' : 'horizontal',
		);
		const percent = splitRatioPercent(browserState.splitRatio);
		divider.setAttribute('aria-valuenow', String(percent));
		divider.setAttribute('aria-valuetext', `${percent}%`);
	}
	ui.start.dataset.splitPane = String(activePane);
	const peer = splitPeerOf(active);
	ensureSplitEmpty();
	browserState.splitPlaceholderPeer =
		peer && !displayed(peer).url && browserState.splitEmptyMounted ? peer : undefined;
	refreshBrowserView();
}

function applySplitRatio(next: number, persist: boolean): void {
	browserState.splitRatio = clampSplitRatio(next);
	const main = activeMainElement();
	if (main && currentPair())
		main.style.setProperty('--split-ratio', String(browserState.splitRatio));
	const divider = document.getElementById('split-divider');
	if (divider && currentPair()) {
		const percent = splitRatioPercent(browserState.splitRatio);
		divider.setAttribute('aria-valuenow', String(percent));
		divider.setAttribute('aria-valuetext', `${percent}%`);
	}
	if (persist) {
		try {
			storage[splitRatioKey] = formatSplitRatio(browserState.splitRatio);
		} catch {}
	}
}

function bindSplitDivider(divider: HTMLElement): void {
	let dragging = false;
	let pointerId: number | undefined;
	const updateFromPointer = (event: PointerEvent) => {
		const main = activeMainElement();
		if (!main) return;
		const rect = main.getBoundingClientRect();
		const layout = paneLayout(rect.width);
		const offset =
			layout === 'side-by-side' ? event.clientX - rect.left : event.clientY - rect.top;
		const extent = layout === 'side-by-side' ? rect.width : rect.height;
		applySplitRatio(splitRatioFromPointer(offset, extent, splitGap), false);
	};
	const finish = (persist: boolean) => {
		if (!dragging) return;
		dragging = false;
		if (pointerId !== undefined && divider.hasPointerCapture(pointerId)) {
			divider.releasePointerCapture(pointerId);
		}
		pointerId = undefined;
		divider.classList.remove('dragging');
		document.body.classList.remove('split-resizing');
		if (persist) applySplitRatio(browserState.splitRatio, true);
	};
	divider.addEventListener('pointerdown', (event) => {
		if (event.button !== 0 || dragging || !currentPair()) return;
		event.preventDefault();
		dragging = true;
		pointerId = event.pointerId;
		divider.setPointerCapture(event.pointerId);
		divider.classList.add('dragging');
		document.body.classList.add('split-resizing');
		updateFromPointer(event);
	});
	divider.addEventListener('pointermove', (event) => {
		if (!dragging || event.pointerId !== pointerId) return;
		updateFromPointer(event);
	});
	divider.addEventListener('pointerup', (event) => {
		if (!dragging || event.pointerId !== pointerId) return;
		updateFromPointer(event);
		finish(true);
	});
	divider.addEventListener('pointercancel', (event) => {
		if (event.pointerId !== pointerId) return;
		finish(true);
	});
	divider.addEventListener('lostpointercapture', () => finish(true));
	divider.addEventListener('dblclick', () => {
		if (!currentPair()) return;
		applySplitRatio(defaultSplitRatio, true);
	});
	divider.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		if (!dragging && currentPair()) rotateSplit();
	});
	divider.addEventListener('keydown', (event) => {
		if (!currentPair()) return;
		const main = activeMainElement();
		const layout = paneLayout(main?.clientWidth || window.innerWidth);
		const next = splitRatioForKey(browserState.splitRatio, event.key, layout, event.shiftKey);
		if (next === undefined) return;
		event.preventDefault();
		applySplitRatio(next, true);
	});
}

export function initSplitLayout(focusTab: (tab: Tab) => void): void {
	focusInSplit = focusTab;
	browserState.splitRatio = parseSplitRatio(storage[splitRatioKey]);
	browserState.splitPreference = parseSplitLayout(storage[splitLayoutKey]);
	const divider = document.getElementById('split-divider');
	if (divider) bindSplitDivider(divider);
	window.addEventListener('resize', () => {
		if (currentPair()) syncSplitLayout();
	});
	document.addEventListener('focusin', (event) => {
		const target = event.target;
		if (!(target instanceof HTMLIFrameElement)) return;
		const tab = browserState.tabs.find((item) => item.session.frame?.element === target);
		if (tab) focusInSplit(tab);
	});
	window.addEventListener('blur', () => {
		window.setTimeout(() => {
			const target = document.activeElement;
			if (!(target instanceof HTMLIFrameElement)) return;
			const tab = browserState.tabs.find((item) => item.session.frame?.element === target);
			if (tab) focusInSplit(tab);
		}, 0);
	});
}
