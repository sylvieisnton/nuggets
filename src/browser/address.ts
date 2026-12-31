import { internalRoute, internalUrl, isInternalUrl } from '../pages/routes';
import { bundledAsset } from '../shared/bundled-asset';
import { storage } from '../shared/storage';

export const customEnginesKey = 'customEngines';
export const maxCustomEngines = 10;
export const maxEngineNameLength = 24;

type CustomEngine = { name: string; template: string };

const builtInDescriptors = [
	{
		name: 'Bing',
		template: 'https://www.bing.com/search?q=%s',
		icon: bundledAsset('/engines/bing.png'),
	},
	{
		name: 'Google',
		template: 'https://www.google.com/search?q=%s',
		icon: bundledAsset('/engines/google.png'),
	},
	{
		name: 'DuckDuckGo',
		template: 'https://duckduckgo.com/?q=%s',
		icon: bundledAsset('/engines/duckduckgo.png'),
	},
	{
		name: 'Brave',
		template: 'https://search.brave.com/search?q=%s',
		icon: bundledAsset('/engines/brave.svg'),
	},
] as const;

const providers: Record<string, string> = Object.fromEntries(
	builtInDescriptors.map((engine) => [engine.name, engine.template]),
);

export const builtInEngines: readonly string[] = builtInDescriptors.map((engine) => engine.name);
export const engines: string[] = [...builtInEngines];
export const engineIcons: Record<string, string> = Object.fromEntries(
	builtInDescriptors.map((engine) => [engine.name, engine.icon]),
);

const fallbackEngineIcon = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#b1acba" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
)}`;

let customEngines: CustomEngine[] = [];

export function engineIcon(name: string): string {
	return engineIcons[name] ?? fallbackEngineIcon;
}

export function validateCustomEngine(
	name: string,
	template: string,
	existing: readonly string[] = [],
): string | undefined {
	const trimmedName = name.trim();
	const trimmedTemplate = template.trim();
	if (!trimmedName) return 'Enter a search engine name.';
	if (trimmedName.length > maxEngineNameLength) {
		return `Name must be ${maxEngineNameLength} characters or fewer.`;
	}
	const lowerName = trimmedName.toLowerCase();
	if (
		[...builtInEngines, ...existing].some((other) => other.trim().toLowerCase() === lowerName)
	) {
		return `A search engine named "${trimmedName}" already exists.`;
	}
	if (!trimmedTemplate) return 'Enter a URL template.';
	if (/[\s\u0000-\u001f\u007f]/.test(trimmedTemplate)) {
		return 'URL template cannot contain spaces or control characters.';
	}
	if (!trimmedTemplate.includes('%s')) {
		return 'URL template must include %s where the search query goes.';
	}
	try {
		const url = new URL(trimmedTemplate.replace(/%s/g, 'query'));
		if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) {
			return 'URL template must be an http(s) URL.';
		}
	} catch {
		return 'Enter a valid URL template, for example https://example.com/search?q=%s';
	}
	return undefined;
}

function sanitizeEngines(items: readonly unknown[]): CustomEngine[] {
	const result: CustomEngine[] = [];
	for (const item of items) {
		if (result.length >= maxCustomEngines) break;
		if (!item || typeof item !== 'object') continue;
		const candidate = item as Record<string, unknown>;
		if (typeof candidate.name !== 'string' || typeof candidate.template !== 'string') continue;
		const name = candidate.name.trim();
		const template = candidate.template.trim();
		const existing = result.map((engine) => engine.name);
		if (validateCustomEngine(name, template, existing)) continue;
		result.push({ name, template });
	}
	return result;
}

export function parseCustomEngines(value: string | null | undefined): CustomEngine[] {
	if (typeof value !== 'string' || !value.trim()) return [];
	let parsed: unknown;
	try {
		parsed = JSON.parse(value);
	} catch {
		return [];
	}
	return Array.isArray(parsed) ? sanitizeEngines(parsed) : [];
}

export function refreshEngines(): string[] {
	let stored: string | undefined;
	try {
		stored = storage[customEnginesKey];
	} catch {
		stored = undefined;
	}
	customEngines = parseCustomEngines(stored);
	engines.splice(
		0,
		engines.length,
		...builtInEngines,
		...customEngines.map((engine) => engine.name),
	);
	return engines;
}

export function customEngineList(): CustomEngine[] {
	return customEngines.map((engine) => ({ ...engine }));
}

export function writeCustomEngines(list: readonly CustomEngine[]): boolean {
	const clean = sanitizeEngines(list);
	try {
		storage[customEnginesKey] = JSON.stringify(clean);
	} catch {
		return false;
	}
	refreshEngines();
	return true;
}

export function searchTemplate(name: string): string {
	if (Object.hasOwn(providers, name)) return providers[name];
	const custom = customEngines.find((engine) => engine.name === name);
	return custom?.template ?? providers.Bing;
}

function authorityHost(value: string): string {
	let rest = value;
	const scheme = /^[a-z][a-z\d+.-]*:\/\//i.exec(rest);
	if (scheme) rest = rest.slice(scheme[0].length);
	else if (rest.startsWith('//')) rest = rest.slice(2);
	const authority = rest.split(/[/?#]/, 1)[0] ?? '';
	const hostPort = authority.slice(authority.lastIndexOf('@') + 1);
	if (hostPort.startsWith('[')) {
		const end = hostPort.indexOf(']');
		return end === -1 ? hostPort : hostPort.slice(0, end + 1);
	}
	const colon = hostPort.indexOf(':');
	return colon === -1 ? hostPort : hostPort.slice(0, colon);
}

function isNumericHost(host: string): boolean {
	return /^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+))*\.?$/i.test(host);
}

function isDottedQuad(host: string): boolean {
	const parts = host.replace(/\.$/, '').split('.');
	return (
		parts.length === 4 &&
		parts.every((part) => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
	);
}

export function resolveAddress(input: string, engine = 'Bing'): string {
	const value = input.trim();
	const route = internalRoute(value);
	if (route) return internalUrl(route);
	if (/^(?:nuggets|chrome):\/\/newtab\/?$/i.test(value)) return '';
	if (isInternalUrl(value)) return value;
	const explicit = /^(https?:)?\/\//i.test(value);
	if (explicit || !/\s/.test(value)) {
		try {
			const url = new URL(
				value.startsWith('//') ? `https:${value}` : explicit ? value : `https://${value}`,
			);
			const host = url.hostname;
			const typedHost = authorityHost(value);
			if (isNumericHost(typedHost) && !isDottedQuad(typedHost)) {
				return searchTemplate(engine).replace(/%s/g, encodeURIComponent(value));
			}
			if (
				explicit ||
				(!url.username &&
					!url.password &&
					(host.includes('.') || host === 'localhost' || host.startsWith('[')))
			) {
				return url.href;
			}
		} catch {}
	}

	return searchTemplate(engine).replace(/%s/g, encodeURIComponent(value));
}

refreshEngines();
