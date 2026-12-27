import { renderCustomize } from './customize-page/render';

export const customizeSidebarId = 'customize-sidebar';

type CustomizeSidebarElements = {
	button: HTMLElement;
	panel: HTMLElement;
	content: HTMLElement;
	closeButton: HTMLElement;
};

type CustomizeRenderOptions = { compact?: boolean };

type CustomizeSidebarOptions = {
	elements: CustomizeSidebarElements;
	changed?: () => void;
	doc?: Pick<Document, 'addEventListener' | 'removeEventListener'>;
	render?: (
		results: HTMLElement,
		actions: { changed: () => void },
		options?: CustomizeRenderOptions,
	) => (() => void) | void;
};

type CustomizeSidebar = {
	isOpen: () => boolean;
	open: () => void;
	close: (options?: { restoreFocus?: boolean }) => void;
	toggle: () => void;
	destroy: () => void;
};

export function initCustomizeSidebar({
	elements,
	changed = () => {},
	doc = document,
	render = renderCustomize,
}: CustomizeSidebarOptions): CustomizeSidebar {
	const { button, panel, content, closeButton } = elements;
	let open = false;
	let rendered = false;
	let syncControls: (() => void) | undefined;

	function ensureRendered() {
		if (rendered) return;
		rendered = true;
		const sync = render(content, { changed }, { compact: true });
		syncControls = typeof sync === 'function' ? sync : undefined;
	}

	function setOpen(next: boolean, restoreFocus = true) {
		if (next === open) return;
		open = next;
		if (open) ensureRendered();
		panel.hidden = !open;
		button.setAttribute('aria-expanded', String(open));
		if (open) {
			syncControls?.();
			closeButton.focus({ preventScroll: true });
		} else if (restoreFocus) {
			button.focus({ preventScroll: true });
		}
	}

	const onButtonClick = () => setOpen(!open);
	const onCloseClick = () => setOpen(false);
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || !open || event.defaultPrevented) return;
		if (typeof document !== 'undefined' && document.querySelector('dialog:modal')) return;
		event.preventDefault();
		event.stopPropagation?.();
		setOpen(false);
	};

	button.setAttribute('aria-controls', customizeSidebarId);
	button.setAttribute('aria-expanded', 'false');
	panel.hidden = true;
	button.addEventListener('click', onButtonClick);
	closeButton.addEventListener('click', onCloseClick);
	doc.addEventListener('keydown', onKeydown);

	return {
		isOpen: () => open,
		open: () => setOpen(true),
		close: (options) => setOpen(false, options?.restoreFocus ?? true),
		toggle: () => setOpen(!open),
		destroy: () => {
			button.removeEventListener('click', onButtonClick);
			closeButton.removeEventListener('click', onCloseClick);
			doc.removeEventListener('keydown', onKeydown);
		},
	};
}
