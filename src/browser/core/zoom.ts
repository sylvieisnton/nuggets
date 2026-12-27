import { rememberSiteZoom } from '../../settings/site-settings';
import { clampZoom, nextZoom, zoomLabel } from '../../settings/zoom';
import { internalHostFor } from './find';
import { saveSession } from './session';
import { currentPair } from './splits';
import { browserState, displayed, type Tab } from './state';
import { notify } from '../../shared/utils';

function setElementZoom(element: HTMLElement | undefined | null, level: number): void {
	if (!element) return;
	if (level === 1) element.style.removeProperty('zoom');
	else element.style.setProperty('zoom', String(level));
}

export function internalZoomTarget(host: ParentNode | null | undefined): HTMLElement | null {
	return host?.querySelector<HTMLElement>('.nuggets-page-content') ?? null;
}

function applyZoomFor(tab: Tab): void {
	const level = tab.zoom ?? 1;
	if (!displayed(tab).url) {
		if (tab === browserState.active) setElementZoom(document.getElementById('start'), level);
		return;
	}
	if (tab.local) {
		setElementZoom(internalZoomTarget(internalHostFor(tab)), level);
		return;
	}
	setElementZoom(tab.session.frame?.element, level);
}

export function applyActiveZoom(): void {
	const active = browserState.active;
	if (!active) return;
	applyZoomFor(active);
	const pair = currentPair();
	if (pair) {
		if (pair.first !== active) applyZoomFor(pair.first);
		if (pair.second !== active) applyZoomFor(pair.second);
	}
}

export function currentZoom(): number {
	return browserState.active?.zoom ?? 1;
}

export function setActiveZoom(level: number): void {
	const active = browserState.active;
	if (!active) return;
	const next = clampZoom(level);
	active.zoom = next;
	if (!active.private) rememberSiteZoom(displayed(active).url, next);
	saveSession();
	applyActiveZoom();
	notify(`Zoom ${zoomLabel(next)}`);
}

export function zoomIn(): void {
	setActiveZoom(nextZoom(currentZoom(), 1));
}

export function zoomOut(): void {
	setActiveZoom(nextZoom(currentZoom(), -1));
}

export function resetZoom(): void {
	setActiveZoom(1);
}
