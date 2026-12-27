import { bytesToBase64, typedArrayKind } from './binary';
import {
	maxSaveObjectKeyLength,
	maxSaveValueBytes,
	maxSaveValueDepth,
	maxSaveValueEntries,
	type EncodedSaveValue,
	type TypedArrayKind,
} from './types';

const unsupportedObjectTags = new Set([
	'Error',
	'Boolean',
	'Number',
	'String',
	'BigInt',
	'Symbol',
	'Promise',
	'WeakMap',
	'WeakSet',
]);

interface EncodeState {
	binaryBytes: number;
	seen: Set<object>;
}

async function encodeValue(
	value: unknown,
	depth: number,
	stack: Set<object>,
	state: EncodeState,
): Promise<EncodedSaveValue> {
	if (depth > maxSaveValueDepth) throw new Error('Saved value is nested too deeply.');
	if (value === null) return null;
	switch (typeof value) {
		case 'undefined':
			return { $type: 'undefined' };
		case 'boolean':
			return value;
		case 'string':
			return value;
		case 'number':
			if (Number.isNaN(value)) return { $type: 'number', value: 'NaN' };
			if (value === Infinity) return { $type: 'number', value: 'Infinity' };
			if (value === -Infinity) return { $type: 'number', value: '-Infinity' };
			if (Object.is(value, -0)) return { $type: 'number', value: '-0' };
			return value;
		case 'bigint':
			return { $type: 'bigint', value: value.toString() };
		case 'symbol':
		case 'function':
			throw new Error(`Cannot back up a ${typeof value} value.`);
	}

	const object = value as object;
	if (stack.has(object)) throw new Error('Cannot back up circular data.');
	if (state.seen.has(object)) {
		throw new Error('Cannot back up data with shared object references.');
	}
	state.seen.add(object);
	stack.add(object);
	try {
		if (object instanceof Date) {
			const time = object.getTime();
			return { $type: 'date', value: Number.isFinite(time) ? time : null };
		}
		if (object instanceof RegExp) {
			return { $type: 'regexp', source: object.source, flags: object.flags };
		}
		if (object instanceof ArrayBuffer) {
			return encodeBinary('arraybuffer', new Uint8Array(object), state);
		}
		if (typeof SharedArrayBuffer !== 'undefined' && object instanceof SharedArrayBuffer) {
			return encodeBinary('arraybuffer', new Uint8Array(object), state);
		}
		if (ArrayBuffer.isView(object)) {
			if (object.byteOffset !== 0 || object.byteLength !== object.buffer.byteLength) {
				throw new Error('Cannot back up a binary view with an offset or a shared buffer.');
			}
			if (state.seen.has(object.buffer)) {
				throw new Error('Cannot back up data with shared object references.');
			}
			state.seen.add(object.buffer);
			const bytes = new Uint8Array(object.buffer, object.byteOffset, object.byteLength);
			if (object instanceof DataView) return encodeBinary('dataview', bytes, state);
			const kind = typedArrayKind(object);
			if (!kind) throw new Error('Cannot back up this binary view.');
			return encodeBinary('typedarray', bytes, state, kind);
		}
		if (typeof Blob !== 'undefined' && object instanceof Blob) {
			const buffer = await object.arrayBuffer();
			const bytes = new Uint8Array(buffer);
			state.binaryBytes += bytes.byteLength;
			if (state.binaryBytes > maxSaveValueBytes) {
				throw new Error('Saved binary data is too large.');
			}
			const base64 = bytesToBase64(bytes);
			if (typeof File !== 'undefined' && object instanceof File) {
				if (!Number.isFinite(object.lastModified)) {
					throw new Error('Cannot back up a File with an invalid timestamp.');
				}
				return {
					$type: 'file',
					name: object.name,
					lastModified: object.lastModified,
					type: object.type,
					base64,
				};
			}
			return { $type: 'blob', type: object.type, base64 };
		}
		if (object instanceof Map) {
			if (object.size > maxSaveValueEntries)
				throw new Error('Saved value has too many entries.');
			const entries: [EncodedSaveValue, EncodedSaveValue][] = [];
			for (const [key, item] of object) {
				entries.push([
					await encodeValue(key, depth + 1, stack, state),
					await encodeValue(item, depth + 1, stack, state),
				]);
			}
			return { $type: 'map', entries };
		}
		if (object instanceof Set) {
			if (object.size > maxSaveValueEntries)
				throw new Error('Saved value has too many entries.');
			const values: EncodedSaveValue[] = [];
			for (const item of object) {
				values.push(await encodeValue(item, depth + 1, stack, state));
			}
			return { $type: 'set', values };
		}
		if (Array.isArray(object)) {
			if (object.length > maxSaveValueEntries)
				throw new Error('Saved value has too many entries.');
			for (const key of Object.keys(object)) {
				const index = Number(key);
				if (
					!Number.isInteger(index) ||
					index < 0 ||
					index >= object.length ||
					String(index) !== key
				) {
					throw new Error('Cannot back up an array with extra properties.');
				}
			}
			const items: EncodedSaveValue[] = [];
			for (let index = 0; index < object.length; index++) {
				if (!(index in object)) throw new Error('Cannot back up a sparse array.');
				items.push(await encodeValue(object[index], depth + 1, stack, state));
			}
			return { $type: 'array', items };
		}
		const objectTag = Object.prototype.toString.call(object).slice(8, -1);
		if (unsupportedObjectTags.has(objectTag)) {
			throw new Error(`Cannot back up a ${objectTag} value.`);
		}
		const keys = Object.keys(object);
		if (keys.length > maxSaveValueEntries) throw new Error('Saved value has too many entries.');
		const entries: [string, EncodedSaveValue][] = [];
		for (const key of keys) {
			if (key.length > maxSaveObjectKeyLength) {
				throw new Error('Cannot back up an object key that is too long.');
			}
			entries.push([
				key,
				await encodeValue(
					(object as Record<string, unknown>)[key],
					depth + 1,
					stack,
					state,
				),
			]);
		}
		return { $type: 'object', entries };
	} finally {
		stack.delete(object);
	}
}

function encodeBinary(
	tag: 'arraybuffer' | 'dataview' | 'typedarray',
	bytes: Uint8Array,
	state: EncodeState,
	kind?: TypedArrayKind,
): EncodedSaveValue {
	state.binaryBytes += bytes.byteLength;
	if (state.binaryBytes > maxSaveValueBytes) throw new Error('Saved binary data is too large.');
	const base64 = bytesToBase64(bytes);
	if (tag === 'typedarray') return { $type: 'typedarray', kind: kind!, base64 };
	if (tag === 'dataview') return { $type: 'dataview', base64 };
	return { $type: 'arraybuffer', base64 };
}

export async function encodeSaveValue(value: unknown): Promise<EncodedSaveValue> {
	return encodeValue(value, 0, new Set(), { binaryBytes: 0, seen: new Set() });
}
