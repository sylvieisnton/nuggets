type Cookie = {
	name: string;
	value: string;
	domain: string;
	hostOnly: boolean;
	path: string;
	secure: boolean;
	httpOnly: boolean;
	expires: number;
};

export class CookieJar {
	private readonly cookies = new Map<string, Cookie>();

	set(url: URL, header: string, fromScript = false): void {
		const [pair, ...attributes] = header.split(';');
		const separator = pair.indexOf('=');
		if (separator < 1) return;
		const cookie: Cookie = {
			name: pair.slice(0, separator).trim(),
			value: pair.slice(separator + 1).trim(),
			domain: url.hostname,
			hostOnly: true,
			path: url.pathname.slice(0, url.pathname.lastIndexOf('/')) || '/',
			secure: false,
			httpOnly: false,
			expires: Infinity,
		};
		let maxAge = false;
		for (const attribute of attributes) {
			const [rawName, ...rest] = attribute.split('=');
			const name = rawName.trim().toLowerCase();
			const value = rest.join('=').trim();
			if (name === 'domain' && value) {
				const domain = value.replace(/^\./, '').toLowerCase();
				if (url.hostname !== domain && !url.hostname.endsWith(`.${domain}`)) return;
				if (!domain.includes('.')) return;
				cookie.domain = domain;
				cookie.hostOnly = false;
			} else if (name === 'path' && value.startsWith('/')) {
				cookie.path = value;
			} else if (name === 'secure') {
				cookie.secure = true;
			} else if (name === 'httponly') {
				cookie.httpOnly = true;
			} else if (name === 'max-age' && /^-?\d+$/.test(value)) {
				maxAge = true;
				cookie.expires = Date.now() + Number(value) * 1000;
			} else if (name === 'expires' && !maxAge) {
				const expires = Date.parse(value);
				if (!Number.isNaN(expires)) cookie.expires = expires;
			}
		}
		const key = `${cookie.domain};${cookie.path};${cookie.name}`;
		if (fromScript && (cookie.httpOnly || this.cookies.get(key)?.httpOnly)) return;
		if (cookie.expires <= Date.now()) this.cookies.delete(key);
		else this.cookies.set(key, cookie);
	}

	header(url: URL, forScript = false): string {
		const matches: Cookie[] = [];
		for (const cookie of this.cookies.values()) {
			if (cookie.expires <= Date.now()) continue;
			if (cookie.secure && url.protocol !== 'https:') continue;
			if (forScript && cookie.httpOnly) continue;
			if (
				url.hostname !== cookie.domain &&
				(cookie.hostOnly || !url.hostname.endsWith(`.${cookie.domain}`))
			) {
				continue;
			}
			const prefix = cookie.path.endsWith('/') ? cookie.path : `${cookie.path}/`;
			if (url.pathname !== cookie.path && !url.pathname.startsWith(prefix)) continue;
			matches.push(cookie);
		}
		return matches
			.sort((a, b) => b.path.length - a.path.length)
			.map(({ name, value }) => `${name}=${value}`)
			.join('; ');
	}
}
