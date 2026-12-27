import { frameIsPrivate } from '../proxy/frame-privacy';
import { unproxiedUrl } from '../proxy/url';
import { readEntries, storage, writeEntries, type Entry } from '../shared/storage';

type Download = Entry & { size?: number };

export type DownloadMessage = {
	type?: string;
	download?: Download;
	frame?: string;
};

const KEY = 'downloads';

export function readDownloads(): Download[] {
	return readEntries(KEY) as Download[];
}

function writeDownloads(entries: Download[]) {
	writeEntries(KEY, entries.slice(0, 250));
}

function addDownload(download: Download) {
	const entries = readDownloads();
	if (entries.some((entry) => entry.url === download.url && entry.time === download.time)) return;
	writeDownloads([download, ...entries]);
	window.dispatchEvent(new CustomEvent('download', { detail: download }));
	window.dispatchEvent(new CustomEvent('downloadchange', { detail: 'added' }));
}

export function handleDownloadMessage(
	data: DownloadMessage | undefined,
): 'ignored' | 'private' | 'recorded' {
	if (data?.type !== 'nuggets-download' || !data.download) return 'ignored';
	const { url, title, time, size } = data.download;
	if (typeof url !== 'string' || typeof title !== 'string' || typeof time !== 'number')
		return 'ignored';
	const download: Download = {
		url: unproxiedUrl(url),
		title,
		time,
		size: typeof size === 'number' ? size : undefined,
	};
	const isPrivate = frameIsPrivate(data.frame);
	if (isPrivate === undefined) return 'ignored';
	if (isPrivate) {
		window.dispatchEvent(new CustomEvent('download', { detail: download }));
		return 'private';
	}
	addDownload(download);
	return 'recorded';
}

export function listenForDownloads() {
	if (!('serviceWorker' in navigator)) return;
	navigator.serviceWorker.addEventListener('message', (event) => {
		handleDownloadMessage(event.data as DownloadMessage | undefined);
	});
}

export function formatSize(size: number | undefined) {
	if (!size || size < 0) return '';
	if (size < 1024) return `${size} B`;
	if (size < 1024 ** 2) return `${(size / 1024).toFixed(1)} KB`;
	return `${(size / 1024 ** 2).toFixed(1)} MB`;
}

export function clearDownloads() {
	storage[KEY] = '[]';
	window.dispatchEvent(new CustomEvent('downloadchange', { detail: 'cleared' }));
}
