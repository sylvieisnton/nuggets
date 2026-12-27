import { storage } from '../shared/storage';

export const leaveConfirmKey = 'leaveConfirm';

let allowedUntil = 0;

export function leaveConfirmEnabled(
	source: Record<string, string | undefined> = storage,
	dev = Boolean(import.meta.env.DEV),
): boolean {
	const value = source[leaveConfirmKey];
	return value === 'on' || (value !== 'off' && !dev);
}

export function allowLeave(now = Date.now(), duration = 1000): void {
	allowedUntil = now + duration;
}

export function handleBeforeUnload(
	event: Pick<BeforeUnloadEvent, 'preventDefault' | 'returnValue'>,
	now = Date.now(),
	enabled = leaveConfirmEnabled(),
): void {
	if (now < allowedUntil || !enabled) return;
	event.preventDefault();
	event.returnValue = true;
}

export function initLeaveGuard(target: Window = window): void {
	target.addEventListener('beforeunload', (event) => handleBeforeUnload(event));
}
