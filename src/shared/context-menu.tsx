import { For } from 'solid-js';
import { render } from '@solidjs/web';
import { icon } from './icons';
import { cycleFocus } from './utils';

type ContextMenuAction = {
	label: string;
	action: () => void;
	icon?: string;
	disabled?: boolean;
};

export type ContextMenuEntry = ContextMenuAction | 'separator';

export function menuSections<T>(...sections: readonly (readonly T[])[]): (T | 'separator')[] {
	return sections
		.filter((section) => section.length > 0)
		.flatMap((section, index) => (index ? ['separator' as const, ...section] : [...section]));
}

type ContextMenuPoint = { x: number; y: number };
type ContextMenuAnchor = { left: number; bottom: number };
type ContextMenuSize = { width: number; height: number };

type ActiveMenu = {
	menu: HTMLElement;
	anchor: Element;
	previousFocus?: HTMLElement;
	dispose: () => void;
};

const FOCUSABLE_SELECTOR = 'button, a[href], input, select, textarea, [tabindex]';
const FOCUSABLE_DESCENDANT_SELECTOR =
	'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]';

export const popupMargin = 8;
export const popupGap = 6;

let active: ActiveMenu | undefined;
let listenersAttached = false;

export function placeContextMenu(options: {
	point?: ContextMenuPoint;
	anchor?: ContextMenuAnchor;
	size: ContextMenuSize;
	viewport: ContextMenuSize;
	margin?: number;
}): { left: number; top: number } {
	const { point, anchor, size, viewport, margin = popupMargin } = options;
	let x = margin;
	let y = margin;
	if (point && (point.x !== 0 || point.y !== 0)) {
		x = point.x;
		y = point.y;
	} else if (anchor) {
		x = anchor.left;
		y = anchor.bottom;
	}
	const clamp = (value: number, extent: number, length: number): number => {
		const max = extent - length - margin;
		if (max < margin) return margin;
		return Math.min(Math.max(value, margin), max);
	};
	return {
		left: clamp(x, viewport.width, size.width),
		top: clamp(y, viewport.height, size.height),
	};
}

export function showContextMenu(
	anchor: Element,
	event: MouseEvent | undefined,
	entries: readonly ContextMenuEntry[],
): HTMLElement {
	event?.preventDefault();
	event?.stopPropagation();
	const previousFocus =
		document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
	dismissContextMenu();
	const menu = document.createElement('div');
	menu.className = 'popup chrome-popup context-menu';
	menu.setAttribute('role', 'menu');
	const onSelect = (entry: ContextMenuAction) => {
		if (active && !active.anchor.isConnected) {
			dismissContextMenu();
			return;
		}
		dismissContextMenu(true);
		entry.action();
	};
	const dispose = render(
		() => <ContextMenuEntries entries={entries} onSelect={onSelect} />,
		menu,
	);
	document.body.append(menu);
	active = { menu, anchor, previousFocus, dispose };
	attachListeners();
	const bounds = anchor.getBoundingClientRect();
	const { left, top } = placeContextMenu({
		point: event ? { x: event.clientX, y: event.clientY } : undefined,
		anchor: { left: bounds.left, bottom: bounds.bottom + popupGap },
		size: { width: menu.offsetWidth, height: menu.offsetHeight },
		viewport: { width: window.innerWidth, height: window.innerHeight },
	});
	menu.style.left = `${left}px`;
	menu.style.top = `${top}px`;
	const [first] = enabledButtons(menu);
	if (first) {
		first.focus();
	} else {
		menu.tabIndex = -1;
		menu.focus();
	}
	return menu;
}

export function dismissContextMenu(restoreFocus = false): Element | undefined {
	const current = active;
	if (!current) return undefined;
	active = undefined;
	current.dispose();
	current.menu.remove();
	if (restoreFocus) {
		const target = resolveFocusTarget(current.anchor, current.previousFocus);
		target?.focus({ preventScroll: true });
	}
	return current.anchor;
}

export function closeContextMenuFor(anchor: Element): void {
	if (active?.anchor === anchor) dismissContextMenu();
}

function ContextMenuEntries(props: {
	entries: readonly ContextMenuEntry[];
	onSelect: (entry: ContextMenuAction) => void;
}) {
	return (
		<For each={props.entries}>
			{(entry) =>
				entry === 'separator' ? (
					<div class="popup-separator" role="separator" />
				) : (
					<button
						type="button"
						role="menuitem"
						disabled={entry.disabled === true}
						onClick={() => props.onSelect(entry)}
					>
						{entry.icon ? (
							<span
								class="popup-icon"
								aria-hidden="true"
								innerHTML={icon(entry.icon)}
							/>
						) : null}
						{entry.label}
					</button>
				)
			}
		</For>
	);
}

function enabledButtons(menu: HTMLElement): HTMLButtonElement[] {
	return Array.from(menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
}

function isFocusable(element: Element | null | undefined): element is HTMLElement {
	return (
		element instanceof HTMLElement &&
		element.isConnected &&
		!element.matches(':disabled') &&
		(element.tabIndex >= 0 || element.matches(FOCUSABLE_SELECTOR))
	);
}

function resolveFocusTarget(
	anchor: Element,
	previousFocus: HTMLElement | undefined,
): HTMLElement | undefined {
	if (
		isFocusable(previousFocus) &&
		(anchor === previousFocus || anchor.contains(previousFocus))
	) {
		return previousFocus;
	}
	if (isFocusable(anchor)) return anchor;
	const descendants = anchor.querySelectorAll<HTMLElement>(FOCUSABLE_DESCENDANT_SELECTOR);
	for (const descendant of descendants) {
		if (isFocusable(descendant)) return descendant;
	}
	if (isFocusable(previousFocus)) return previousFocus;
	return undefined;
}

function dismissStaleMenu(): boolean {
	if (!active || active.anchor.isConnected) return false;
	dismissContextMenu();
	return true;
}

function moveFocus(offset: number): void {
	if (active) cycleFocus(enabledButtons(active.menu), offset);
}

function attachListeners(): void {
	if (listenersAttached) return;
	listenersAttached = true;
	document.addEventListener('pointerdown', (event) => {
		if (!active) return;
		if (dismissStaleMenu()) return;
		if (event.target instanceof Node && !active.menu.contains(event.target)) {
			dismissContextMenu();
		}
	});
	document.addEventListener(
		'keydown',
		(event) => {
			if (!active) return;
			if (dismissStaleMenu()) return;
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				event.stopImmediatePropagation?.();
				dismissContextMenu(true);
				return;
			}
			if (event.key === 'Tab') {
				event.preventDefault();
				event.stopPropagation();
				dismissContextMenu(true);
				return;
			}
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				event.stopPropagation();
				moveFocus(event.key === 'ArrowDown' ? 1 : -1);
				return;
			}
			if (event.key === 'Home' || event.key === 'End') {
				event.preventDefault();
				event.stopPropagation();
				const buttons = enabledButtons(active.menu);
				if (!buttons.length) return;
				(event.key === 'Home' ? buttons[0] : buttons[buttons.length - 1]).focus();
			}
		},
		true,
	);
	document.addEventListener(
		'scroll',
		(event) => {
			if (!active) return;
			if (dismissStaleMenu()) return;
			if (event.target instanceof Node && active.menu.contains(event.target)) return;
			dismissContextMenu();
		},
		true,
	);
	window.addEventListener('resize', () => {
		if (!active) return;
		if (dismissStaleMenu()) return;
		const focused = active.menu.contains(document.activeElement);
		dismissContextMenu(focused);
	});
	window.addEventListener('blur', () => {
		dismissContextMenu();
	});
}
