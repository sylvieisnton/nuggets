import { render } from '@solidjs/web';
import { popupGap, popupMargin } from '../shared/context-menu';
import { readTabMenuSections, type TabMenuSections } from './menu/sections';
import { TabMenuPanel, type TabMenuOptions } from './menu/panel';

export { filterTabEntries, formatRelativeTime, tabDomain } from './menu/entries';
export {
	parseTabMenuSections,
	readTabMenuSections,
	tabMenuSectionsKey,
	type SectionKey,
	type TabMenuSections,
} from './menu/sections';
export {
	TabMenuAction,
	TabMenuRow,
	TabMenuSection,
	type TabMenuActionProps,
	type TabMenuRowProps,
	type TabMenuSectionProps,
} from './menu/views';
export {
	TabMenuPanel,
	type ClosedTabEntry,
	type TabMenuEntry,
	type TabMenuOptions,
	type TabMenuPanelProps,
} from './menu/panel';

type TabMenuState = {
	panel: HTMLElement;
	anchor: HTMLElement;
	options: TabMenuOptions;
	input: HTMLInputElement;
	expanded: TabMenuSections;
	dispose: () => void;
};

let menu: TabMenuState | undefined;
const attachedDocuments = new WeakSet<Document>();

function attachGlobalListeners(): void {
	if (attachedDocuments.has(document)) return;
	attachedDocuments.add(document);
	document.addEventListener('pointerdown', (event) => {
		if (!menu || !(event.target instanceof Node)) return;
		if (menu.panel.contains(event.target)) return;
		if (menu.anchor.contains(event.target)) return;
		closeTabMenu();
	});
	document.addEventListener('keydown', (event) => {
		if (!menu || event.key !== 'Escape') return;
		event.preventDefault();
		const anchor = menu.anchor;
		closeTabMenu();
		anchor.focus({ preventScroll: true });
	});
	window.addEventListener('resize', () => {
		if (menu) closeTabMenu();
	});
}

export function closeTabMenu(): void {
	if (!menu) return;
	const current = menu;
	menu = undefined;
	current.dispose();
	if (current.panel.isConnected) current.panel.remove();
	current.anchor.setAttribute('aria-expanded', 'false');
}

export function openTabMenu(anchor: HTMLElement, options: TabMenuOptions): void {
	if (menu && menu.anchor === anchor) {
		closeTabMenu();
		anchor.focus({ preventScroll: true });
		return;
	}
	closeTabMenu();
	attachGlobalListeners();

	const host = document.createElement('div');
	let panel: HTMLElement | undefined;
	let input: HTMLInputElement | undefined;
	const close = () => closeTabMenu();
	const dispose = render(
		() => (
			<TabMenuPanel
				options={options}
				onClose={close}
				onReady={(ready) => {
					panel = ready;
					input =
						ready.querySelector<HTMLInputElement>('.tab-menu-search-input') ??
						undefined;
				}}
			/>
		),
		host,
	);
	if (!panel || !input) {
		dispose();
		return;
	}

	menu = {
		panel,
		anchor,
		options,
		input,
		expanded: readTabMenuSections(),
		dispose,
	};
	anchor.setAttribute('aria-expanded', 'true');

	const clamp = (value: number, min: number, max: number): number =>
		Math.max(min, Math.min(value, max));
	const bounds = anchor.getBoundingClientRect();
	const left = clamp(
		bounds.left,
		popupMargin,
		window.innerWidth - panel.offsetWidth - popupMargin,
	);
	const top = clamp(
		bounds.bottom + popupGap,
		popupMargin,
		window.innerHeight - panel.offsetHeight - popupMargin,
	);
	panel.style.left = `${left}px`;
	panel.style.top = `${top}px`;
	input.focus({ preventScroll: true });
}
