import { bookmarkFolderSeparator, folderDepth } from './bookmarks';

export const topLevelOptionLabel = 'Top level';

export function matchFolder(folders: readonly string[], selected: string | undefined): string {
	const wanted = selected?.trim().toLowerCase();
	if (!wanted) return '';
	return folders.find((folder) => folder.toLowerCase() === wanted) ?? '';
}

export function requestedFolderPath(parent: string | undefined, name: string): string {
	const value = name.trim();
	if (!value) return '';
	const cleanParent = parent?.trim();
	return cleanParent ? `${cleanParent}${bookmarkFolderSeparator}${value}` : value;
}

export function folderIndent(folder: string): number {
	return Math.max(0, folderDepth(folder) - 1);
}
