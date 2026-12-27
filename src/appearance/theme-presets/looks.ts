import type { ThemeData, ThemeDefinition, ThemeLook, ThemeLookData } from './types';
import { isRecord } from '../../shared/utils';

const optionalKeys = ['textShadow', 'flatText', 'chromeColor', 'chrome'] as const;
const optionalBackgroundKeys = ['image', 'overlay'] as const;

function withoutNone(record: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(Object.entries(record).filter(([, value]) => value != null));
}

function inheritLook(own: object, other: object): Record<string, unknown> {
	const look: Record<string, unknown> = { ...other, ...own };
	const ownBackground = (own as Record<string, unknown>).background;
	const otherBackground = (other as Record<string, unknown>).background;
	if (isRecord(ownBackground) && isRecord(otherBackground)) {
		look.background = { ...otherBackground, ...ownBackground };
	}
	if (isRecord(look.background)) look.background = withoutNone(look.background);
	return withoutNone(look);
}

export function resolveLooks(
	dark: object,
	light: object,
): { dark: Record<string, unknown>; light: Record<string, unknown> } {
	return { dark: inheritLook(dark, light), light: inheritLook(light, dark) };
}

function lookData(look: ThemeLook, other: ThemeLook): ThemeLookData {
	const data: ThemeLookData = {
		...look,
		background: { ...look.background },
		...(look.chrome && { chrome: { ...look.chrome } }),
	};
	for (const key of optionalKeys) {
		if (look[key] === undefined && other[key] !== undefined) data[key] = null;
	}
	for (const key of optionalBackgroundKeys) {
		if (look.background[key] === undefined && other.background[key] !== undefined) {
			data.background![key] = null;
		}
	}
	return data;
}

function sameValue(first: unknown, second: unknown): boolean {
	if (!isRecord(first) || !isRecord(second)) return first === second;
	const keys = Object.keys(first);
	return (
		keys.length === Object.keys(second).length &&
		keys.every((key) => sameValue(first[key], second[key]))
	);
}

function differences(data: object, base: object): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(data).filter(
			([key, value]) => !sameValue(value, (base as Record<string, unknown>)[key]),
		),
	);
}

export function toThemeData(theme: ThemeDefinition): ThemeData {
	const dark = lookData(theme.dark, theme.light);
	const full = lookData(theme.light, theme.dark);
	const { background, ...light } = differences(full, dark) as ThemeLookData;
	const backgroundChanges = differences(full.background!, dark.background!);
	return {
		name: theme.name,
		...(theme.editableColor !== undefined && { editableColor: theme.editableColor }),
		dark,
		light: {
			...light,
			...(Object.keys(backgroundChanges).length && { background: backgroundChanges }),
		},
	};
}
