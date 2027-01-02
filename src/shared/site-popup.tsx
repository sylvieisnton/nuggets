import { activeFindTarget } from '../browser/browser';
import { popupGap, popupMargin } from './context-menu';
import { icon } from './icons';

export type SitePopupContent = {
	readonly refresh: () => void;
	readonly subscribe: () => () => void;
	readonly dispose: () => void;
};

export type SitePopupOptions = {
	readonly id: string;
	readonly className: string;
	readonly label: string;
	readonly mount: (panel: HTMLElement, isDestroyed: () => boolean) => SitePopupContent;
};

type SitePopup = {
	readonly anchor: HTMLElement;
	readonly panel: HTMLElement;
	readonly destroy: () => void;
};

export function activeFrameDocument(): Document | undefined {
	try {
		const target = activeFindTarget();
		if (target.kind !== 'frame') return undefined;
		const root = target.root;
		if (!root || root.nodeType !== 9) return undefined;
		return root as Document;
	} catch {
		return undefined;
	}
}

export function PopupIcon(props: { name: string }) {
	return <span class="popup-icon" aria-hidden="true" innerHTML={icon(props.name)} />;
}

function placePopup(panel: HTMLElement, anchor: HTMLElement): void {
	const rect = anchor.getBoundingClientRect();
	const width = panel.offsetWidth;
	const height = panel.offsetHeight;
	const maxLeft = window.innerWidth - width - popupMargin;
	const maxTop = window.innerHeight - height - popupMargin;
	const left =
		maxLeft < popupMargin ? popupMargin : Math.min(Math.max(rect.left, popupMargin), maxLeft);
	const top =
		maxTop < popupMargin
			? popupMargin
			: Math.min(Math.max(rect.bottom + popupGap, popupMargin), maxTop);
	panel.style.left = `${left}px`;
	panel.style.top = `${top}px`;
}

export function createSitePopupController(options: SitePopupOptions) {
	let activePopup: SitePopup | undefined;

	function close(restoreFocus = false): void {
		const popup = activePopup;
		if (!popup) return;
		activePopup = undefined;
		popup.destroy();
		if (restoreFocus) popup.anchor.focus({ preventScroll: true });
	}

	function createPopup(anchor: HTMLElement): SitePopup {
		const panel = document.createElement('div');
		panel.className = `popup chrome-popup ${options.className}`;
		panel.id = options.id;
		panel.setAttribute('role', 'dialog');
		panel.setAttribute('aria-label', options.label);
		panel.tabIndex = -1;

		let destroyed = false;
		const content = options.mount(panel, () => destroyed);
		document.body.append(panel);

		const unsubscribe = content.subscribe();

		let frameDocument: Document | undefined;
		let dismissListenersAttached = false;
		const onFramePointerDown = () => close();
		const syncFrameDocument = () => {
			if (!dismissListenersAttached) return;
			const next = activeFrameDocument();
			if (next === frameDocument) return;
			if (frameDocument) {
				try {
					frameDocument.removeEventListener('pointerdown', onFramePointerDown, true);
				} catch {}
			}
			frameDocument = next;
			if (frameDocument) {
				try {
					frameDocument.addEventListener('pointerdown', onFramePointerDown, true);
				} catch {}
			}
		};
		const onPageChange = () => {
			content.refresh();
			syncFrameDocument();
		};

		const onPointerDown = (event: PointerEvent) => {
			const target = event.target;
			if (!(target instanceof Node)) return;
			if (panel.contains(target) || anchor.contains(target)) return;
			close();
		};

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			close(true);
		};

		const onResize = () => close();

		const onBlur = () => {
			const popup = activePopup;
			if (!popup) return;
			setTimeout(() => {
				if (activePopup === popup && document.activeElement?.matches('#frames iframe')) {
					close();
				}
			}, 0);
		};

		const attachDismissListeners = () => {
			if (destroyed || dismissListenersAttached) return;
			dismissListenersAttached = true;
			document.addEventListener('pointerdown', onPointerDown);
			document.addEventListener('keydown', onKeyDown);
			window.addEventListener('resize', onResize);
			window.addEventListener('blur', onBlur);
			syncFrameDocument();
		};

		window.addEventListener('pagechange', onPageChange);
		queueMicrotask(attachDismissListeners);

		const destroy = () => {
			if (destroyed) return;
			destroyed = true;
			unsubscribe();
			window.removeEventListener('pagechange', onPageChange);
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('resize', onResize);
			window.removeEventListener('blur', onBlur);
			if (frameDocument) {
				try {
					frameDocument.removeEventListener('pointerdown', onFramePointerDown, true);
				} catch {}
				frameDocument = undefined;
			}
			content.dispose();
			panel.remove();
			anchor.setAttribute('aria-expanded', 'false');
		};

		placePopup(panel, anchor);

		return { anchor, panel, destroy };
	}

	function toggle(anchor: HTMLElement): void {
		if (!anchor) return;
		if (activePopup?.anchor === anchor) {
			close(true);
			return;
		}
		close();
		const popup = createPopup(anchor);
		activePopup = popup;
		anchor.setAttribute('aria-expanded', 'true');
		popup.panel.focus({ preventScroll: true });
	}

	return { close, toggle };
}
