import { base64ToBytes, copyBytes, createTypedArray, typedArrayKinds } from './binary';
import {
	maxSaveObjectKeyLength,
	maxSaveValueDepth,
	maxSaveValueEntries,
	type EncodedSaveValue,
	type TypedArrayKind,
} from './types';
import { defineOwn } from './utils';
import { isRecord } from '../../shared/utils';

const specialNumbers = new Set(['NaN', 'Infinity', '-Infinity', '-0']);

function decodeValue(value: unknown, depth: number, state: { binaryBytes: number }): unknown {
	if (depth > maxSaveValueDepth)
		throw new Error('Save file contains a value that is nested too deeply.');
	if (
		value === null ||
		typeof value === 'boolean' ||
		typeof value === 'number' ||
		typeof value === 'string'
	) {
		if (typeof value === 'number' && !Number.isFinite(value)) {
			throw new Error('Save file contains an invalid number.');
		}
		return value;
	}
	if (!isRecord(value) || !('$type' in value)) {
		throw new Error('Save file contains an invalid value.');
	}
	const tag = value.$type;
	switch (tag) {
		case 'undefined':
			return undefined;
		case 'number': {
			const raw = value.value;
			if (typeof raw !== 'string' || !specialNumbers.has(raw)) {
				throw new Error('Save file contains an invalid number.');
			}
			if (raw === 'NaN') return NaN;
			if (raw === 'Infinity') return Infinity;
			if (raw === '-Infinity') return -Infinity;
			return -0;
		}
		case 'bigint': {
			const raw = value.value;
			if (typeof raw !== 'string' || !/^-?(0|[1-9]\d*)$/.test(raw)) {
				throw new Error('Save file contains an invalid integer.');
			}
			return BigInt(raw);
		}
		case 'date': {
			const raw = value.value;
			if (raw === null) return new Date(NaN);
			if (typeof raw !== 'number' || !Number.isFinite(raw)) {
				throw new Error('Save file contains an invalid date.');
			}
			return new Date(raw);
		}
		case 'regexp': {
			if (typeof value.source !== 'string' || typeof value.flags !== 'string') {
				throw new Error('Save file contains an invalid regular expression.');
			}
			try {
				return new RegExp(value.source, value.flags);
			} catch {
				throw new Error('Save file contains an invalid regular expression.');
			}
		}
		case 'arraybuffer':
			return copyBytes(base64ToBytes(value.base64 as string, state));
		case 'typedarray': {
			if (
				typeof value.kind !== 'string' ||
				!typedArrayKinds.includes(value.kind as TypedArrayKind)
			) {
				throw new Error('Save file contains an invalid binary type.');
			}
			const buffer = copyBytes(base64ToBytes(value.base64 as string, state));
			return createTypedArray(value.kind as TypedArrayKind, buffer);
		}
		case 'dataview': {
			const buffer = copyBytes(base64ToBytes(value.base64 as string, state));
			return new DataView(buffer);
		}
		case 'blob': {
			if (typeof value.type !== 'string')
				throw new Error('Save file contains an invalid blob.');
			const bytes = base64ToBytes(value.base64 as string, state);
			return new Blob([copyBytes(bytes)], { type: value.type });
		}
		case 'file': {
			if (
				typeof value.name !== 'string' ||
				typeof value.type !== 'string' ||
				typeof value.lastModified !== 'number' ||
				!Number.isFinite(value.lastModified)
			) {
				throw new Error('Save file contains an invalid file.');
			}
			const buffer = copyBytes(base64ToBytes(value.base64 as string, state));
			if (typeof File !== 'undefined') {
				return new File([buffer], value.name, {
					type: value.type,
					lastModified: value.lastModified,
				});
			}
			return new Blob([buffer], { type: value.type });
		}
		case 'map': {
			if (!Array.isArray(value.entries))
				throw new Error('Save file contains an invalid map.');
			if (value.entries.length > maxSaveValueEntries) {
				throw new Error('Saved value has too many entries.');
			}
			const map = new Map<unknown, unknown>();
			for (const entry of value.entries) {
				if (!Array.isArray(entry) || entry.length !== 2) {
					throw new Error('Save file contains an invalid map entry.');
				}
				map.set(
					decodeValue(entry[0], depth + 1, state),
					decodeValue(entry[1], depth + 1, state),
				);
			}
			return map;
		}
		case 'set': {
			if (!Array.isArray(value.values)) throw new Error('Save file contains an invalid set.');
			if (value.values.length > maxSaveValueEntries) {
				throw new Error('Saved value has too many entries.');
			}
			const set = new Set<unknown>();
			for (const item of value.values) set.add(decodeValue(item, depth + 1, state));
			return set;
		}
		case 'array': {
			if (!Array.isArray(value.items))
				throw new Error('Save file contains an invalid array.');
			if (value.items.length > maxSaveValueEntries) {
				throw new Error('Saved value has too many entries.');
			}
			const items: unknown[] = [];
			for (const item of value.items) items.push(decodeValue(item, depth + 1, state));
			return items;
		}
		case 'object': {
			if (!Array.isArray(value.entries))
				throw new Error('Save file contains an invalid object.');
			if (value.entries.length > maxSaveValueEntries) {
				throw new Error('Saved value has too many entries.');
			}
			const result: Record<string, unknown> = {};
			for (const entry of value.entries) {
				if (
					!Array.isArray(entry) ||
					entry.length !== 2 ||
					typeof entry[0] !== 'string' ||
					entry[0].length > maxSaveObjectKeyLength
				) {
					throw new Error('Save file contains an invalid object entry.');
				}
				defineOwn(result, entry[0], decodeValue(entry[1], depth + 1, state));
			}
			return result;
		}
		default:
			throw new Error('Save file contains an unsupported value.');
	}
}

export function decodeSaveValue(value: EncodedSaveValue): unknown {
	return decodeValue(value, 0, { binaryBytes: 0 });
}
