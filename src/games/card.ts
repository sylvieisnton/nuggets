export type GameCard = {
	id: string;
	title: string;
	image: string;
	url: string;
	tags: string[];
	source: string;
	providerLabel: string;
	hostLabel: string;
	searchValue: string;
};

export const cardGap = 12;
export const rowHeight = 128;
export const collectionCategoryPrefix = 'collection:';

export function gameCaptionParts(game: GameCard): string[] {
	const provider = game.providerLabel.trim();
	const host = game.hostLabel.trim();
	const parts = [provider, host.toLowerCase() === 'library' ? '' : host].filter(Boolean);
	if (!parts.length) return [];
	if (parts.join(' ').toLowerCase() === game.title.trim().toLowerCase()) return [];
	return parts;
}

export function gameHue(value: string): number {
	let hash = 0;
	for (const character of value) hash = (Math.imul(hash, 31) + character.codePointAt(0)!) | 0;
	return (hash >>> 0) % 360;
}

export function gameInitials(title: string): string {
	const words = title.match(/[\p{L}\p{N}]+/gu) ?? [];
	const initials = words
		.slice(0, 2)
		.map((word) => Array.from(word)[0])
		.join('')
		.toUpperCase();
	return Array.from(initials).slice(0, 2).join('') || '?';
}
