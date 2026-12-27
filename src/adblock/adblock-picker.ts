import { cssSelectorForElement, type SelectorElement } from './adblock-picker-selector';
export { cssSelectorForElement, escapeCssIdentifier } from './adblock-picker-selector';

const pickerAttribute = 'data-nuggets-adblock-picker';
const elementNodeType = 1;

const suppressedPickerEvents = [
	'pointerdown',
	'mousedown',
	'pointerup',
	'mouseup',
	'auxclick',
	'contextmenu',
] as const;

let activePickerCancel: (() => void) | undefined;

function setStyle(element: { style?: unknown }, name: string, value: string): void {
	const style = element.style as
		| {
				setProperty?: (property: string, val: string, priority?: string) => void;
				[key: string]: unknown;
		  }
		| undefined;
	if (!style) return;
	if (typeof style.setProperty === 'function') {
		style.setProperty(name, value, 'important');
		return;
	}
	const camel = name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
	style[camel] = value;
	if (camel !== name) style[name] = value;
}

function setStyles(element: { style?: unknown }, styles: Record<string, string>): void {
	for (const [name, value] of Object.entries(styles)) setStyle(element, name, value);
}

function setAttribute(
	element: { setAttribute?: (name: string, value: string) => void },
	name: string,
	value: string,
): void {
	if (typeof element.setAttribute === 'function') element.setAttribute(name, value);
}

function addListener(
	target: EventTarget | undefined | null,
	type: string,
	listener: (event: Event) => void,
): void {
	try {
		target?.addEventListener(type, listener, true);
	} catch {}
}

function removeListener(
	target: EventTarget | undefined | null,
	type: string,
	listener: (event: Event) => void,
): void {
	try {
		target?.removeEventListener(type, listener, true);
	} catch {}
}

function isPickerNode(target: unknown): boolean {
	let node = target as SelectorElement | null | undefined;
	let guard = 0;
	while (node && typeof node === 'object' && guard++ < 1000) {
		if (typeof node.hasAttribute === 'function' && node.hasAttribute(pickerAttribute))
			return true;
		if (
			typeof node.getAttribute === 'function' &&
			node.getAttribute(pickerAttribute) !== null
		) {
			return true;
		}
		node = node.parentElement ?? null;
	}
	return false;
}

function elementForTarget(target: unknown): SelectorElement | null {
	if (!target || typeof target !== 'object') return null;
	const node = target as SelectorElement;
	if (node.nodeType === elementNodeType) return node;
	return node.parentElement ?? null;
}

export function startElementPicker(doc: Document, onPick: (selector: string) => void): () => void {
	activePickerCancel?.();
	const view = doc?.defaultView;
	if (!doc || view === null || typeof doc.createElement !== 'function') return () => {};
	const win = (view ?? (doc as unknown as EventTarget)) as Window & EventTarget;
	const parentWindow =
		typeof window !== 'undefined' && window !== (win as unknown) ? window : undefined;

	const highlight = doc.createElement('div');
	setAttribute(highlight, pickerAttribute, 'highlight');
	setStyles(highlight, {
		position: 'fixed',
		display: 'none',
		left: '0px',
		top: '0px',
		width: '0px',
		height: '0px',
		'pointer-events': 'none',
		'z-index': '2147483646',
		border: '2px solid #ff9362',
		background: 'rgba(255, 147, 98, 0.22)',
		'border-radius': '4px',
		'box-sizing': 'border-box',
		margin: '0',
		padding: '0',
	});

	const banner = doc.createElement('div');
	setAttribute(banner, pickerAttribute, 'banner');
	setStyles(banner, {
		position: 'fixed',
		top: '0px',
		left: '0px',
		right: '0px',
		'z-index': '2147483647',
		display: 'flex',
		'align-items': 'center',
		'justify-content': 'space-between',
		gap: '12px',
		padding: '10px 14px',
		background: '#17121a',
		color: '#ffffff',
		'font-family': 'system-ui, sans-serif',
		'font-size': '14px',
		'font-weight': '600',
		'box-sizing': 'border-box',
		'box-shadow': '0 2px 12px rgba(0, 0, 0, 0.35)',
	});

	const bannerText = doc.createElement('span');
	bannerText.textContent = 'Click an element to hide it';
	const cancelButton = doc.createElement('button');
	setAttribute(cancelButton, 'type', 'button');
	cancelButton.textContent = 'Cancel';
	setStyles(cancelButton, {
		padding: '6px 12px',
		border: '1px solid rgba(255, 255, 255, 0.25)',
		'border-radius': '6px',
		background: '#ff9362',
		color: '#17121a',
		font: 'inherit',
		'font-size': '13px',
		'font-weight': '600',
		cursor: 'pointer',
	});
	banner.append(bannerText, cancelButton);

	const parent = doc.body ?? doc.documentElement;
	if (parent && typeof parent.append === 'function') parent.append(highlight, banner);

	let cancelled = false;
	const cancel = () => {
		if (cancelled) return;
		cancelled = true;
		removeListener(win, 'pointermove', onPointerMove);
		removeListener(win, 'mousemove', onPointerMove);
		removeListener(win, 'click', onClick);
		removeListener(win, 'keydown', onKeyDown);
		for (const type of suppressedPickerEvents) removeListener(win, type, onSuppressedEvent);
		removeListener(win, 'pagehide', onPageHide);
		if (parentWindow) {
			removeListener(parentWindow, 'keydown', onKeyDown);
			removeListener(parentWindow, 'pagechange', onPageChange);
		}
		try {
			highlight.remove();
		} catch {}
		try {
			banner.remove();
		} catch {}
		if (activePickerCancel === cancel) activePickerCancel = undefined;
	};

	const onPointerMove = (event: Event) => {
		const target = event.target;
		if (!target || isPickerNode(target)) {
			setStyle(highlight, 'display', 'none');
			return;
		}
		const element = elementForTarget(target);
		if (!element || typeof element.getBoundingClientRect !== 'function') return;
		const rect = element.getBoundingClientRect();
		setStyle(highlight, 'display', 'block');
		setStyle(highlight, 'left', `${rect.left}px`);
		setStyle(highlight, 'top', `${rect.top}px`);
		setStyle(highlight, 'width', `${rect.width}px`);
		setStyle(highlight, 'height', `${rect.height}px`);
	};

	const onClick = (event: Event) => {
		const target = event.target;
		if (!target || isPickerNode(target)) return;
		event.preventDefault();
		event.stopPropagation();
		event.stopImmediatePropagation();
		const element = elementForTarget(target);
		if (!element) return;
		const selector = cssSelectorForElement(element as unknown as Element);
		cancel();
		onPick(selector);
	};

	const onKeyDown = (event: Event) => {
		if ((event as KeyboardEvent).key !== 'Escape') return;
		event.preventDefault();
		event.stopPropagation();
		cancel();
	};

	const onSuppressedEvent = (event: Event) => {
		if (event.target && isPickerNode(event.target)) return;
		event.preventDefault();
		event.stopPropagation();
		event.stopImmediatePropagation();
	};

	const onPageHide = () => cancel();

	const onPageChange = () => cancel();

	if (typeof cancelButton.addEventListener === 'function') {
		cancelButton.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			cancel();
		});
	}

	addListener(win, 'pointermove', onPointerMove);
	addListener(win, 'mousemove', onPointerMove);
	addListener(win, 'click', onClick);
	addListener(win, 'keydown', onKeyDown);
	for (const type of suppressedPickerEvents) addListener(win, type, onSuppressedEvent);
	addListener(win, 'pagehide', onPageHide);
	if (parentWindow) {
		addListener(parentWindow, 'keydown', onKeyDown);
		addListener(parentWindow, 'pagechange', onPageChange);
	}
	activePickerCancel = cancel;
	return cancel;
}
