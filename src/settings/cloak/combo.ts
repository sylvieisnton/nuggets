import { formatShortcutKeys } from '../../browser/keyboard';

export type ComboEvent = Pick<
	KeyboardEvent,
	'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'
> &
	Partial<Pick<KeyboardEvent, 'code'>>;

const modifierKeys = new Set([
	'Alt',
	'AltGraph',
	'CapsLock',
	'Control',
	'Meta',
	'NumLock',
	'OS',
	'ScrollLock',
	'Shift',
	'Super',
	'Symbol',
]);

const comboModifiers: readonly [key: string, flag: keyof ComboEvent, label: string][] = [
	['control', 'ctrlKey', 'Ctrl'],
	['alt', 'altKey', 'Alt'],
	['shift', 'shiftKey', 'Shift'],
	['meta', 'metaKey', 'Meta'],
];

const modifierAliases: Record<string, string> = {
	control: 'Ctrl',
	ctrl: 'Ctrl',
	alt: 'Alt',
	option: 'Alt',
	shift: 'Shift',
	meta: 'Meta',
	cmd: 'Meta',
	command: 'Meta',
};

const comboModifierOrder = ['Ctrl', 'Alt', 'Shift', 'Meta'];

let capturingCombo = false;

export function isCapturingCombo(): boolean {
	return capturingCombo;
}

export function setCapturingCombo(value: boolean): void {
	capturingCombo = value;
}

export function isModifierOnly(event: Pick<KeyboardEvent, 'key'>): boolean {
	return modifierKeys.has(event.key);
}

export function normalizeComboKey(key: string): string {
	if (key === ' ' || key === 'Spacebar') return 'Space';
	if (key === '+') return 'Plus';
	if (key.length === 1) return key.toUpperCase();
	return key;
}

function functionKey(key: string): boolean {
	return /^F(?:[1-9]|1[0-2])$/.test(key);
}

export function comboFromEvent(event: ComboEvent): string | undefined {
	if (isModifierOnly(event)) return undefined;
	const physical = /^(?:Key|Digit)([A-Z0-9])$/.exec(event.code ?? '')?.[1];
	const key =
		event.altKey && physical && !/^[a-z0-9]$/i.test(event.key)
			? physical
			: normalizeComboKey(event.key);
	if (!key) return undefined;
	const modifiers = comboModifiers
		.filter(([, flag]) => Boolean(event[flag]))
		.map(([, , label]) => label);
	if (!modifiers.some((label) => label !== 'Shift') && !functionKey(key)) return undefined;
	return [...modifiers, key].join('+');
}

export function parseCombo(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const parts = value.split('+').map((part) => part.trim());
	if (parts.some((part) => !part)) return undefined;
	const key = normalizeComboKey(parts[parts.length - 1]);
	if (!key || modifierKeys.has(key)) return undefined;
	if (parts.length === 1) return functionKey(key) ? key : undefined;
	const modifiers = new Set<string>();
	for (const part of parts.slice(0, -1)) {
		const canonical = modifierAliases[part.toLowerCase()];
		if (!canonical) return undefined;
		modifiers.add(canonical);
	}
	if (
		!modifiers.has('Ctrl') &&
		!modifiers.has('Alt') &&
		!modifiers.has('Meta') &&
		!functionKey(key)
	)
		return undefined;
	return [...comboModifierOrder.filter((modifier) => modifiers.has(modifier)), key].join('+');
}

export function comboDisplay(combo: string): string {
	const parsed = parseCombo(combo) ?? combo;
	const parts = parsed.split('+');
	const key = parts.pop() ?? '';
	const modifiers = formatShortcutKeys(parts);
	return [...modifiers, key === 'Plus' ? '+' : key].join('+');
}

export function comboMatches(event: ComboEvent, combo: string | undefined): boolean {
	if (!combo) return false;
	const expected = parseCombo(combo);
	if (!expected) return false;
	return comboFromEvent(event) === expected;
}
