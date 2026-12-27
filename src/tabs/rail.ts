import { storage } from '../shared/storage';

export const defaultTabRailWidth = 214;
export const minTabRailWidth = 150;
export const maxTabRailWidth = 480;
export const minTabContentWidth = 320;
export const collapsedTabRailWidth = 44;
export const tabRailWidthKey = 'tabRailWidth';
export const tabRailStateKey = 'tabRail';
export const tabRailCollapseThreshold = collapsedTabRailWidth + 20;

const keyboardStep = 16;

export function maxWidthFor(viewportWidth: number): number {
	return Math.max(minTabRailWidth, Math.min(maxTabRailWidth, viewportWidth - minTabContentWidth));
}

export function clampTabRailWidth(width: number, viewportWidth = 1280): number {
	return Math.min(maxWidthFor(viewportWidth), Math.max(minTabRailWidth, width));
}

export function isTabRailCollapsed(): boolean {
	return storage[tabRailStateKey] === 'collapsed';
}

export function setTabRailCollapsed(collapsed: boolean): void {
	storage[tabRailStateKey] = collapsed ? 'collapsed' : 'expanded';
}

export function resolveTabRailDrag(
	clientX: number,
	viewportWidth = 1280,
): { collapsed: boolean; width: number } {
	const width = Math.round(clientX);
	if (width <= tabRailCollapseThreshold) return { collapsed: true, width: collapsedTabRailWidth };
	return { collapsed: false, width: clampTabRailWidth(width, viewportWidth) };
}

export function parseTabRailWidth(value: string | undefined, viewportWidth = 1280): number {
	const text = value?.trim() ?? '';
	const parsed = text ? Number(text) : Number.NaN;
	const width = Number.isFinite(parsed) ? Math.round(parsed) : defaultTabRailWidth;
	return clampTabRailWidth(width, viewportWidth);
}

function handle(): HTMLElement | null {
	return document.getElementById('tab-resize');
}

function syncTop() {
	const header = document.querySelector<HTMLElement>('body > header');
	const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
	document.body.style.setProperty('--tab-rail-top', `${top}px`);
}

function syncAttributes(width: number, viewportWidth: number, collapsed = false) {
	const element = handle();
	if (!element) return;
	element.setAttribute(
		'aria-valuemin',
		String(collapsed ? collapsedTabRailWidth : minTabRailWidth),
	);
	element.setAttribute('aria-valuemax', String(maxWidthFor(viewportWidth)));
	element.setAttribute('aria-valuenow', String(collapsed ? collapsedTabRailWidth : width));
	element.setAttribute('aria-valuetext', collapsed ? 'Collapsed' : `${width} pixels`);
	element.title = collapsed
		? 'Drag to expand the tab sidebar. Double-click to reset.'
		: 'Drag to resize the tab sidebar. Double-click to reset.';
}

function render(width: number, viewportWidth: number, collapsed = false) {
	document.body.style.setProperty('--tab-rail-width', `${width}px`);
	syncAttributes(width, viewportWidth, collapsed);
}

export function applyTabRailWidth(): number {
	const viewportWidth = window.innerWidth;
	const width = parseTabRailWidth(storage[tabRailWidthKey], viewportWidth);
	if (isTabRailCollapsed()) {
		render(collapsedTabRailWidth, viewportWidth, true);
		return collapsedTabRailWidth;
	}
	render(width, viewportWidth);
	return width;
}

function saveWidth(width: number, viewportWidth: number) {
	const clamped = clampTabRailWidth(width, viewportWidth);
	storage[tabRailWidthKey] = String(clamped);
	render(clamped, viewportWidth);
	return clamped;
}

export function initTabRailResize(onChange?: () => void) {
	const element = handle();
	if (!element) return;
	applyTabRailWidth();
	syncTop();
	const header = document.querySelector<HTMLElement>('body > header');
	if (header) new ResizeObserver(syncTop).observe(header);

	let dragging = false;
	let pointerId: number | undefined;
	let dragWidth = 0;
	let dragCollapsed = false;

	const updateFromPointer = (clientX: number) => {
		const viewportWidth = window.innerWidth;
		const resolved = resolveTabRailDrag(clientX, viewportWidth);
		dragCollapsed = resolved.collapsed;
		dragWidth = resolved.width;
		if (isTabRailCollapsed() !== dragCollapsed) {
			setTabRailCollapsed(dragCollapsed);
			onChange?.();
		}
		render(dragWidth, viewportWidth, dragCollapsed);
	};

	const finishDrag = () => {
		if (!dragging) return;
		dragging = false;
		document.body.classList.remove('tab-rail-resizing');
		if (pointerId !== undefined && element.hasPointerCapture(pointerId)) {
			element.releasePointerCapture(pointerId);
		}
		pointerId = undefined;
		if (dragCollapsed) return;
		saveWidth(dragWidth, window.innerWidth);
	};

	element.addEventListener('pointerdown', (event) => {
		if (event.button !== 0 || dragging) return;
		event.preventDefault();
		dragging = true;
		pointerId = event.pointerId;
		element.setPointerCapture(event.pointerId);
		document.body.classList.add('tab-rail-resizing');
		updateFromPointer(event.clientX);
	});

	element.addEventListener('pointermove', (event) => {
		if (!dragging || event.pointerId !== pointerId) return;
		updateFromPointer(event.clientX);
	});

	element.addEventListener('pointerup', (event) => {
		if (event.pointerId !== pointerId) return;
		updateFromPointer(event.clientX);
		finishDrag();
	});

	element.addEventListener('pointercancel', (event) => {
		if (event.pointerId !== pointerId) return;
		finishDrag();
	});

	element.addEventListener('lostpointercapture', finishDrag);

	element.addEventListener('dblclick', () => {
		const viewportWidth = window.innerWidth;
		const width = parseTabRailWidth(undefined, viewportWidth);
		if (isTabRailCollapsed()) {
			setTabRailCollapsed(false);
			onChange?.();
		}
		saveWidth(width, viewportWidth);
	});

	element.addEventListener('keydown', (event) => {
		const viewportWidth = window.innerWidth;
		const current = parseTabRailWidth(storage[tabRailWidthKey], viewportWidth);
		if (isTabRailCollapsed()) {
			let next: number | undefined;
			if (event.key === 'ArrowRight') next = current;
			else if (event.key === 'End') next = maxWidthFor(viewportWidth);
			else return;
			event.preventDefault();
			setTabRailCollapsed(false);
			onChange?.();
			saveWidth(next, viewportWidth);
			return;
		}
		let next: number | undefined;
		if (event.key === 'ArrowLeft') next = current - keyboardStep;
		else if (event.key === 'ArrowRight') next = current + keyboardStep;
		else if (event.key === 'Home') next = minTabRailWidth;
		else if (event.key === 'End') next = maxWidthFor(viewportWidth);
		else return;
		event.preventDefault();
		saveWidth(next, viewportWidth);
	});

	window.addEventListener('resize', () => {
		if (!dragging) applyTabRailWidth();
	});
}
