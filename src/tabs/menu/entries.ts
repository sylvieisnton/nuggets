export function tabDomain(url: string): string {
	const value = url.trim();
	if (!value) return '';
	if (value.toLowerCase().startsWith('nuggets://')) return 'nuggets';
	try {
		const parsed = new URL(value);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
		return parsed.hostname.replace(/^www\./, '').toLowerCase();
	} catch {
		return '';
	}
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
	const elapsed = now - timestamp;
	if (!(elapsed > 0)) return 'just now';
	const seconds = Math.floor(elapsed / 1000);
	if (seconds < 60) return 'just now';
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	if (days < 7) return `${days}d ago`;
	const weeks = Math.floor(days / 7);
	return `${weeks}w ago`;
}

export function filterTabEntries<T extends { title: string; url: string }>(
	entries: readonly T[],
	query: string,
): T[] {
	const normalized = query.trim().toLowerCase();
	if (!normalized) return [...entries];
	return entries.filter((entry) =>
		`${entry.title} ${entry.url}`.toLowerCase().includes(normalized),
	);
}
