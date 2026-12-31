import { createFrameKeydownWatcher } from '../shared/frame-keydown';
import { isEditableTarget, isMacPlatform, shortcutFor } from './keyboard';

function forwardShortcut(event: KeyboardEvent): void {
	if (
		!event.isTrusted ||
		event.isComposing ||
		event.key === 'Process' ||
		(event.altKey && isMacPlatform() && isEditableTarget(event.target)) ||
		!shortcutFor(event)
	)
		return;
	const forwarded = new KeyboardEvent('keydown', {
		key: event.key,
		code: event.code,
		ctrlKey: event.ctrlKey,
		metaKey: event.metaKey,
		altKey: event.altKey,
		shiftKey: event.shiftKey,
		repeat: event.repeat,
		bubbles: true,
		cancelable: true,
	});
	document.dispatchEvent(forwarded);
	if (forwarded.defaultPrevented) {
		event.preventDefault();
		event.stopPropagation();
	}
}

export const forwardFrameShortcuts = createFrameKeydownWatcher(forwardShortcut);
