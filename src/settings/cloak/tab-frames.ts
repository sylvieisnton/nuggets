import { createFrameKeydownWatcher } from '../../shared/frame-keydown';
import { comboMatches, isCapturingCombo } from './combo';
import { leaveTo, readPanicKeyConfig, silenceMedia, triggerPanic } from './panic';

function handleCloakKeydown(event: KeyboardEvent): void {
	if (isCapturingCombo() || !event.isTrusted) return;
	if (event.isComposing || event.key === 'Process') return;
	const config = readPanicKeyConfig();
	if (!config.enabled || !config.combo || !config.url) return;
	if (!comboMatches(event, config.combo)) return;
	event.preventDefault();
	event.stopPropagation();
	if (event.repeat) return;
	triggerPanic(config, {
		silence: () => silenceMedia(),
		replace: (url) => leaveTo(url),
	});
}

export const watchCloakFrame = createFrameKeydownWatcher(handleCloakKeydown);
