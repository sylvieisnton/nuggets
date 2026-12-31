import { assets } from './static-assets';
import { routePath } from './routes';

export function bundledAsset(path: string): string {
	return Object.hasOwn(assets, path) ? assets[path] : routePath(path);
}
