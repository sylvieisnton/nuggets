import { maxSaveValueBytes, type TypedArrayKind } from './types';

type TypedArrayConstructor = new (buffer: ArrayBuffer) => ArrayBufferView;

export const typedArrayConstructors = {
	Int8Array: () => Int8Array,
	Uint8Array: () => Uint8Array,
	Uint8ClampedArray: () => Uint8ClampedArray,
	Int16Array: () => Int16Array,
	Uint16Array: () => Uint16Array,
	Int32Array: () => Int32Array,
	Uint32Array: () => Uint32Array,
	Float32Array: () => Float32Array,
	Float64Array: () => Float64Array,
	BigInt64Array: () => BigInt64Array,
	BigUint64Array: () => BigUint64Array,
} satisfies Record<string, () => TypedArrayConstructor>;

export const typedArrayKinds = Object.keys(typedArrayConstructors) as readonly TypedArrayKind[];

function isBase64Code(code: number): boolean {
	return (
		(code >= 65 && code <= 90) ||
		(code >= 97 && code <= 122) ||
		(code >= 48 && code <= 57) ||
		code === 43 ||
		code === 47
	);
}

function isValidBase64(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const length = value.length;
	if (length % 4 !== 0) return false;
	if (length === 0) return true;
	let end = length;
	if (value.charCodeAt(length - 1) === 61) {
		end = value.charCodeAt(length - 2) === 61 ? length - 2 : length - 1;
	}
	for (let index = 0; index < end; index++) {
		if (!isBase64Code(value.charCodeAt(index))) return false;
	}
	return true;
}

export function bytesToBase64(bytes: Uint8Array): string {
	let binary = '';
	const chunk = 0x8000;
	for (let index = 0; index < bytes.length; index += chunk) {
		binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
	}
	return btoa(binary);
}

export function base64ToBytes(base64: string, state: { binaryBytes: number }): Uint8Array {
	if (typeof base64 !== 'string') {
		throw new Error('Save file contains invalid binary data.');
	}
	const remaining = maxSaveValueBytes - state.binaryBytes;
	if (remaining < 0 || base64.length > Math.ceil(remaining / 3) * 4 + 4) {
		throw new Error('Saved binary data is too large.');
	}
	if (!isValidBase64(base64)) {
		throw new Error('Save file contains invalid binary data.');
	}
	let binary: string;
	try {
		binary = atob(base64);
	} catch {
		throw new Error('Save file contains invalid binary data.');
	}
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index++) {
		bytes[index] = binary.charCodeAt(index);
	}
	state.binaryBytes += bytes.byteLength;
	if (state.binaryBytes > maxSaveValueBytes) {
		throw new Error('Saved binary data is too large.');
	}
	return bytes;
}

export function copyBytes(bytes: Uint8Array): ArrayBuffer {
	const buffer = new ArrayBuffer(bytes.byteLength);
	new Uint8Array(buffer).set(bytes);
	return buffer;
}

export function typedArrayKind(value: ArrayBufferView): TypedArrayKind | undefined {
	return typedArrayKinds.find(
		(kind) =>
			typeof globalThis[kind] !== 'undefined' &&
			value instanceof typedArrayConstructors[kind](),
	);
}

export function createTypedArray(kind: TypedArrayKind, buffer: ArrayBuffer): ArrayBufferView {
	return new (typedArrayConstructors[kind]())(buffer);
}
