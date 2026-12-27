export const maxImageDataUrlLength = 2000000;
const storedImageDataUrlPattern = /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i;

export function isImageDataUrl(value: unknown): value is string {
	return typeof value === 'string' && /^data:image\//i.test(value);
}

export function isStoredImageDataUrl(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value.length <= maxImageDataUrlLength &&
		storedImageDataUrlPattern.test(value)
	);
}

export async function decodeImageDataUrl(source: unknown): Promise<string | undefined> {
	if (!isImageDataUrl(source)) return;
	try {
		const image = new Image();
		image.src = source;
		await image.decode();
		return source;
	} catch {
		return;
	}
}

export async function readResponsePrefix(response: Response, limit: number) {
	const reader = response.body?.getReader();
	if (!reader) return { bytes: new Uint8Array(), complete: true };
	const chunks: Uint8Array[] = [];
	let size = 0;
	let complete = false;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				complete = true;
				break;
			}
			const available = limit - size;
			const chunk = value.subarray(0, available);
			chunks.push(chunk);
			size += chunk.byteLength;
			if (value.byteLength > available) break;
		}
	} finally {
		if (!complete) await reader.cancel().catch(() => undefined);
		reader.releaseLock();
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return { bytes, complete };
}

function dataUrl(blob: Blob) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

function imageType(bytes: Uint8Array, text: string) {
	if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
	if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
	if (bytes[0] === 0x47 && bytes[1] === 0x49) return 'image/gif';
	if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) return 'image/x-icon';
	if (
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	) {
		return 'image/webp';
	}
	if (text.includes('<svg')) return 'image/svg+xml';
	return undefined;
}

export async function readImageDataUrl(
	response: Response,
	limit?: number,
): Promise<string | undefined> {
	let blob: Blob;
	if (limit === undefined) {
		blob = await response.blob();
	} else {
		const { bytes, complete } = await readResponsePrefix(response, limit);
		if (!complete) return;
		const type = response.headers.get('content-type')?.split(';')[0].trim() ?? '';
		blob = new Blob([bytes], { type });
	}
	if (!blob.type.startsWith('image/')) {
		const buffer = await blob.arrayBuffer();
		const bytes = new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength));
		const text = new TextDecoder().decode(buffer.slice(0, 200)).toLowerCase();
		const type = imageType(bytes, text);
		if (!type) return;
		blob = new Blob([buffer], { type });
	}
	const source = await decodeImageDataUrl(await dataUrl(blob));
	if (!source) throw new Error('Could not decode the image');
	return source;
}
