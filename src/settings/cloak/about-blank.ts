import { allowLeave } from '../leave-guard';
import { notify } from '../../shared/utils';
import { defaultPanicUrl, readTabDisguiseSettings, resolveTabDisguise } from './model';
import { readPanicKeyConfig } from './panic';

const frameFeatures =
	'fullscreen; picture-in-picture; clipboard-read; clipboard-write; autoplay; gamepad';

/** False when Nuggets already runs inside a frame. */
export function canOpenAboutBlank(win: Window = window): boolean {
	return win.top === win;
}

export function openInAboutBlank(): boolean {
	const popup = window.open('about:blank', '_blank');
	if (!popup) {
		notify('Allow pop-ups for this site to open about:blank.');
		return false;
	}
	const disguise = resolveTabDisguise(readTabDisguiseSettings());
	const page = popup.document;
	page.title = disguise.title;
	const icon = page.createElement('link');
	icon.rel = 'icon';
	icon.href = new URL(disguise.src, location.origin).href;
	page.head.append(icon);
	const frame = page.createElement('iframe');
	frame.title = disguise.title;
	frame.allow = frameFeatures;
	frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
	frame.src = `${location.origin}/`;
	page.body.style.margin = '0';
	page.body.append(frame);
	frame.focus();
	allowLeave();
	location.replace(readPanicKeyConfig().url ?? defaultPanicUrl);
	return true;
}
