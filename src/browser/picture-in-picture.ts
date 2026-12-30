import { notify } from '../shared/utils';
import { activeFindRoot } from './browser';

export function findVideos(root: Document | ShadowRoot | Element): HTMLVideoElement[] {
	const videos: HTMLVideoElement[] = [];
	for (const element of root.querySelectorAll('*')) {
		if (element.tagName === 'VIDEO') videos.push(element as HTMLVideoElement);
		if (element.shadowRoot) videos.push(...findVideos(element.shadowRoot));
		if (element.tagName === 'IFRAME' || element.tagName === 'FRAME') {
			try {
				const child = (element as HTMLIFrameElement).contentDocument;
				if (child) videos.push(...findVideos(child));
			} catch {}
		}
	}
	return videos;
}

export function pickVideo(videos: readonly HTMLVideoElement[]): HTMLVideoElement | undefined {
	const playing = (video: HTMLVideoElement) => Number(!video.paused && !video.ended);
	const area = (video: HTMLVideoElement) => video.clientWidth * video.clientHeight;
	return [...videos].sort((a, b) => playing(b) - playing(a) || area(b) - area(a))[0];
}

function activeVideos(): HTMLVideoElement[] {
	const root = activeFindRoot();
	return root ? findVideos(root) : [];
}

export function pictureInPictureAvailable(): boolean {
	return activeVideos().length > 0;
}

export function pictureInPictureOpen(): boolean {
	return activeVideos().some((video) => video.ownerDocument.pictureInPictureElement === video);
}

export async function togglePictureInPicture(): Promise<void> {
	const videos = activeVideos();
	const current = videos.find((video) => video.ownerDocument.pictureInPictureElement === video);
	const video = current ?? pickVideo(videos);
	if (!video) {
		notify('No video on this page.');
		return;
	}
	if (!current && typeof video.requestPictureInPicture !== 'function') {
		notify('This browser only allows picture-in-picture from its own video controls.');
		return;
	}
	try {
		if (current) {
			await video.ownerDocument.exitPictureInPicture();
		} else {
			video.disablePictureInPicture = false;
			await video.requestPictureInPicture();
		}
	} catch {
		notify('Could not start picture-in-picture. Play the video, then try again.');
	}
}
