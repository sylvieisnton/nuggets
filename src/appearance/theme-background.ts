import { proxiedUrl } from '../proxy';
import { backgroundCss, type WallpaperStyle } from './wallpaper';

const images = new Map<string, Promise<string | undefined>>();
const pending = new WeakMap<HTMLElement, Map<string, symbol>>();

export const startBackgroundProperty = '--start-background';
export const internalBackgroundProperty = '--internal-background';

export function needsProxy(image: string): boolean {
	return /^https?:\/\//i.test(image);
}

export async function resolveBackgroundImage(
	image: string | undefined,
): Promise<string | undefined> {
	if (!image || !needsProxy(image)) return image;
	let request = images.get(image);
	if (!request) {
		request = proxiedUrl(image)
			.catch(() => undefined)
			.then((resolved) => {
				if (!resolved) images.delete(image);
				return resolved;
			});
		images.set(image, request);
	}
	return request;
}

export function applyBackground(
	element: HTMLElement,
	style: WallpaperStyle,
	property: string,
): void {
	const { image } = style;
	const properties = pending.get(element) ?? new Map<string, symbol>();
	const token = Symbol();
	pending.set(element, properties);
	properties.set(property, token);

	if (!image || !needsProxy(image)) {
		element.style.setProperty(property, backgroundCss(style, image));
		return;
	}

	element.style.setProperty(property, backgroundCss(style, undefined));
	void resolveBackgroundImage(image).then((resolved) => {
		if (resolved && properties.get(property) === token) {
			element.style.setProperty(property, backgroundCss(style, resolved));
		}
	});
}
