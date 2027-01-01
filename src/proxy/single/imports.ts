export type ImportMap = { exact: Map<string, string>; prefixes: [string, string][] };

export type SerializedImportMap = { exact: [string, string][]; prefixes: [string, string][] };

export function emptyImportMap(): ImportMap {
	return { exact: new Map(), prefixes: [] };
}

export function absoluteUrl(value: string, base: string): string | undefined {
	try {
		const url = new URL(value.trim(), base);
		return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
	} catch {
		return undefined;
	}
}

export function moduleResolver(imports: ImportMap) {
	return (specifier: string, base: string): string | undefined => {
		const mapped = imports.exact.get(specifier);
		if (mapped) return mapped;
		const relative = /^(\.{0,2}\/|[a-z][a-z\d+.-]*:)/i.test(specifier);
		const key = (relative && absoluteUrl(specifier, base)) || specifier;
		const exact = imports.exact.get(key);
		if (exact) return exact;
		for (const [prefix, target] of imports.prefixes) {
			if (key.startsWith(prefix)) return absoluteUrl(key.slice(prefix.length), target);
		}
		return relative ? absoluteUrl(specifier, base) : undefined;
	};
}
