import { notify } from './utils';

export async function copyText(
	text: string,
	successMessage = 'Link copied',
	failureMessage = 'Could not copy link',
): Promise<boolean> {
	try {
		const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
		if (!clipboard || typeof clipboard.writeText !== 'function') {
			notify(failureMessage);
			return false;
		}
		await clipboard.writeText(text);
		notify(successMessage);
		return true;
	} catch {
		notify(failureMessage);
		return false;
	}
}
