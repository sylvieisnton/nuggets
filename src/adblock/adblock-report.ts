import {
	adblockFilterLists,
	adblockModes,
	adblockSiteHost,
	isAdblockAllowlisted,
	type AdblockSiteStats,
	type AdblockStatus,
} from './';
import { VERSION } from '../shared/version';

type AdblockReportEnvironment = {
	version?: string;
	userAgent?: string;
	platform?: string;
};

const reportBaseUrl = 'https://github.com/sylvieisnton/nuggets/issues/new';

function describeListIds(ids: readonly string[]): string {
	if (!ids.length) return 'None';
	return ids
		.map((id) => {
			const name = adblockFilterLists.find((list) => list.id === id)?.name;
			return name && name !== id ? `${name} (${id})` : id;
		})
		.join(', ');
}

function sanitizeReportUrl(url: string): string {
	const trimmed = typeof url === 'string' ? url.trim() : '';
	if (!trimmed) return '';
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
			return `${parsed.origin}${parsed.pathname}`;
		}
	} catch {}
	return trimmed;
}

function defaultUserAgent(): string {
	if (typeof navigator !== 'undefined' && navigator?.userAgent) return navigator.userAgent;
	return 'Unknown';
}

function defaultPlatform(): string {
	if (typeof navigator !== 'undefined' && navigator?.platform) return navigator.platform;
	return 'Unknown';
}

export function buildAdblockReportUrl(
	url: string,
	status: AdblockStatus,
	stats?: AdblockSiteStats,
	environment?: AdblockReportEnvironment,
): string {
	const sanitizedUrl = sanitizeReportUrl(url);
	const host = adblockSiteHost(sanitizedUrl) || sanitizedUrl || 'website';
	const siteUrl = sanitizedUrl || '(none)';
	const modeId = status?.mode ?? 'off';
	const mode = adblockModes.find((entry) => entry.id === modeId);
	const modeLabel = mode?.label ?? modeId;
	const allowlisted = stats ? stats.allowlisted : isAdblockAllowlisted(sanitizedUrl);
	const blockedRequests = stats ? stats.blockedRequests : 0;
	const loadedLists = describeListIds(status?.loadedLists ?? []);
	const failedLists = status?.failedLists?.length
		? describeListIds(status.failedLists)
		: undefined;
	const version = environment?.version || VERSION;
	const userAgent = environment?.userAgent || defaultUserAgent();
	const platform = environment?.platform || defaultPlatform();

	const lines = [
		'### What happened?',
		'',
		'<!-- Describe the ad, annoyance, or broken page, and what you expected instead. -->',
		'',
		'### Site',
		'',
		`- Site URL: ${siteUrl}`,
		`- Host: ${host}`,
		'',
		'### Ad blocking on this site',
		'',
		`- Filtering mode: ${modeLabel} (${modeId})`,
		`- Allowlisted on this site: ${allowlisted ? 'yes' : 'no'}`,
		`- Requests blocked on this site: ${blockedRequests}`,
		'',
		'### Filtering engine',
		'',
		`- Loaded lists: ${loadedLists}`,
		`- Network rules: ${status?.networkRules ?? 0}`,
		`- Cosmetic rules: ${status?.cosmeticRules ?? 0}`,
	];
	if (failedLists !== undefined) lines.push(`- Failed lists: ${failedLists}`);
	lines.push(
		'',
		'### Diagnostics',
		'',
		`- Nuggets version: ${version}`,
		`- User agent: ${userAgent}`,
		`- Platform: ${platform}`,
	);

	const params = new URLSearchParams();
	params.set('title', `Ad blocking issue on ${host}`);
	params.set('body', lines.join('\n'));
	return `${reportBaseUrl}?${params.toString()}`;
}
