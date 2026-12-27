import { createBookmarkBar } from './bookmark-bar-view/controller';
import type { BookmarkBarActions, BookmarkBarController } from './bookmark-bar-view/types';
import './bookmark-bar.scss';

export type Actions = BookmarkBarActions;

const bars = new WeakMap<HTMLElement, BookmarkBarController>();

export function renderBookmarkBar(container: HTMLElement, actions: Actions): void {
	let controller = bars.get(container);
	if (!controller) {
		controller = createBookmarkBar(container);
		bars.set(container, controller);
	}
	controller.render(actions);
}
