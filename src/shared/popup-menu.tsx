import { For } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import { popupGap, popupMargin } from './context-menu';
import { escapeHtml } from './utils';
import { icon } from './icons';

export type PopupAction = {
	label: string;
	icon?: string;
	image?: string;
	action: () => void;
	current?: boolean;
};

export type PopupEntry = PopupAction | 'separator';

type PopupOptions = {
	align?: HTMLElement;
	gap?: number;
};

type ActivePopup = {
	anchor: HTMLElement;
	panel: HTMLElement;
	dispose: () => void;
};

function entryMarkup(entry: PopupAction): string {
	const symbol = entry.image
		? `<img src="${escapeHtml(entry.image)}" alt="" draggable="false">`
		: entry.icon
			? icon(entry.icon)
			: '';
	return `${symbol}${escapeHtml(entry.label)}`;
}

let active: ActivePopup | undefined;
let listening = false;

function PopupEntries(props: { entries: PopupEntry[] }): JSX.Element {
	return (
		<For each={props.entries}>
			{(entry) =>
				entry === 'separator' ? (
					<div class="popup-separator" role="separator"></div>
				) : (
					<button
						type="button"
						class={entry.current ? 'current' : undefined}
						aria-current={entry.current ? 'true' : undefined}
						innerHTML={entryMarkup(entry)}
						onClick={() => {
							dismissPopup();
							entry.action();
						}}
					/>
				)
			}
		</For>
	);
}

export function initPopupMenus(): void {
	if (listening) return;
	listening = true;
	document.addEventListener('pointerdown', (event) => {
		if (!active || !(event.target instanceof Node)) return;
		if (!active.panel.contains(event.target) && !active.anchor.contains(event.target)) {
			dismissPopup();
		}
	});
	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape' || !active || event.defaultPrevented) return;
		event.preventDefault();
		event.stopPropagation();
		dismissPopup()?.focus();
	});
	window.addEventListener('resize', () => dismissPopup());
	window.addEventListener('blur', () => {
		const open = active;
		if (!open) return;
		setTimeout(() => {
			if (active === open && document.activeElement?.matches('#frames iframe'))
				dismissPopup();
		}, 0);
	});
}

export function hasPopup(): boolean {
	return active !== undefined;
}

export function dismissPopup(): HTMLElement | undefined {
	const current = active;
	if (!current) return undefined;
	active = undefined;
	current.panel.remove();
	current.dispose();
	return current.anchor;
}

export function showPopup(
	anchor: HTMLElement,
	entries: PopupEntry[],
	{ align = anchor, gap = popupGap }: PopupOptions = {},
): void {
	if (active?.anchor === anchor) {
		dismissPopup()?.focus();
		return;
	}
	dismissPopup();
	initPopupMenus();
	const panel = document.createElement('div');
	panel.className = anchor.closest('header') ? 'popup chrome-popup' : 'popup';
	const dispose = render(() => <PopupEntries entries={entries} />, panel);
	document.body.append(panel);
	active = { anchor, panel, dispose };
	const rect = align.getBoundingClientRect();
	panel.style.left =
		Math.max(popupMargin, Math.min(rect.left, innerWidth - panel.offsetWidth - popupMargin)) +
		'px';
	panel.style.top =
		Math.min(rect.bottom + gap, innerHeight - panel.offsetHeight - popupMargin) + 'px';
	panel.querySelector('button')?.focus();
}
