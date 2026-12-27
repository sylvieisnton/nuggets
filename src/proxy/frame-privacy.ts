type PrivacyCheck = () => boolean;

const framePrefixPattern = /^\/~\/sj\/[^/]+\/[^/]+\//;
const frameOwners = new Map<string, PrivacyCheck>();

export function normalizeFramePrefix(value: string | undefined): string {
	if (typeof value !== 'string' || !value) return '';
	let path = value;
	if (!path.startsWith('/')) {
		try {
			path = new URL(value).pathname;
		} catch {
			return '';
		}
	}
	const match = framePrefixPattern.exec(path);
	return match ? match[0] : '';
}

export function registerFramePrivacy(prefix: string, isPrivate: PrivacyCheck): () => void {
	const key = normalizeFramePrefix(prefix);
	if (!key) return () => {};
	frameOwners.set(key, isPrivate);
	return () => {
		if (frameOwners.get(key) === isPrivate) frameOwners.delete(key);
	};
}

export function frameIsPrivate(prefix: string | undefined): boolean | undefined {
	const key = normalizeFramePrefix(prefix);
	if (!key) return undefined;
	const check = frameOwners.get(key);
	if (!check) return undefined;
	try {
		return check() === true;
	} catch {
		return true;
	}
}

export function ownsFrame(prefix: string | undefined): boolean {
	const key = normalizeFramePrefix(prefix);
	return Boolean(key) && frameOwners.has(key);
}
