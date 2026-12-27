import type { NavigationKind } from '../history.ts';

export type ChangeListener = (url: string, title?: string, kind?: NavigationKind) => void;
export type ErrorListener = (message: string) => void;
export type IconListener = (src: string | undefined, settled: boolean) => void;

export type ProxyFrameOptions = {
	onNewTab?: (url: string) => void;
	onFrame?: (window: Window) => void;
	isPrivate?: () => boolean;
};

export type ProxyFrame = {
	element: HTMLIFrameElement;
	navigate(url: string): void;
	traverse(target: string, direction?: 'back' | 'forward'): boolean;
	reload(): void;
	onChange(cb: ChangeListener): void;
	onError(cb: ErrorListener): void;
	onIcon(cb: IconListener): void;
	dispose(): void;
};

export type NavigationLike = {
	addEventListener(
		type: string,
		listener: (event: { navigationType?: string | null }) => void,
	): void;
	removeEventListener(
		type: string,
		listener: (event: { navigationType?: string | null }) => void,
	): void;
};
