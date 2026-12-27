import type { GameCard } from '../card';
import { type GameEntry } from '../types';
import { isHttpUrl } from '../../shared/utils';

function normalizeTagValue(tag: string): string {
	const value = tag.trim().toLowerCase();
	switch (true) {
		case value.includes('featured'):
		case value.includes('trending'):
		case value.includes('popular'):
		case value.includes('top rated'):
		case value.includes('top-rated'):
		case value === 'top':
		case value === 'hot':
			return 'popular';
		case value.includes('multiplayer'):
		case value.includes('multi-player'):
		case value.includes('multi player'):
		case value.includes('co-op'):
		case value.includes('coop'):
		case value.includes('versus'):
		case value.includes('2 player'):
		case value.includes('two player'):
		case value.includes('.io'):
			return 'multiplayer';
		case value.includes('horror'):
		case value.includes('scary'):
		case value.includes('spooky'):
		case value.includes('creepy'):
		case value.includes('haunted'):
		case value.includes('zombie'):
			return 'horror';
		case value.includes('emulator'):
		case value.includes('emulation'):
		case value.includes('retro'):
		case value.includes('arcade'):
		case value.includes('game boy'):
		case value.includes('gameboy'):
		case value.includes('nintendo'):
		case value.includes('nes'):
		case value.includes('snes'):
		case value.includes('n64'):
		case value.includes('gba'):
		case value.includes('gbc'):
		case value.includes('sega'):
		case value.includes('playstation'):
		case value.includes('ps1'):
			return 'emulator';
		default:
			return value;
	}
}

function inferGameTags(game: GameEntry): string[] {
	const values = [game.name ?? '', game.url ?? '', ...(game.tags ?? [])];
	return [
		...new Set(
			values
				.map(normalizeTagValue)
				.filter((tag) => ['popular', 'multiplayer', 'horror', 'emulator'].includes(tag)),
		),
	];
}

function normalizeTags(tags: string[]): string[] {
	return [...new Set(['all', ...tags].filter(Boolean).map(normalizeTagValue))];
}

function getHostLabel(url: string): string {
	if (!url) return 'library';
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return 'library';
	}
}

function getProviderLabel(source: string): string {
	switch (source) {
		case 'gnMath':
			return 'GN-Math';
		case 'truffled':
			return 'Truffled';
		case 'selenite':
			return 'Selenite';
		case 'velara':
			return 'Velara';
		case 'dogeub':
			return 'DogeUB';
		default:
			return source;
	}
}

function normalizeImage(image: string | undefined): string {
	if (!image) return '';
	const resolved = image.startsWith('//') ? `https:${image}` : image;
	return isHttpUrl(resolved) ? resolved : '';
}

export function mapGame(game: GameEntry, source: string): GameCard {
	const url = game.url ?? '';
	const tags = normalizeTags([...(game.tags ?? []), ...inferGameTags(game)]);
	const hostLabel = getHostLabel(url);
	return {
		id: game.id,
		title: game.name,
		image: normalizeImage(game.image),
		url,
		tags,
		source,
		providerLabel: getProviderLabel(source),
		hostLabel,
		searchValue: [game.name, url, source, hostLabel, ...tags].join(' ').toLowerCase(),
	};
}
