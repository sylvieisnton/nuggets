import type { ScramjetClient } from '@mercuryworkshop/scramjet';
import type { Frame, ManagedPlugin } from '@mercuryworkshop/scramjet-controller';
import { adblockBlocksRequest, adblockCosmeticStyle, injectAdblockStyle } from '../../adblock';
import { blockedProxyResponse, isBlockedProxyUrl } from '../blocked-hosts.ts';
import {
	normalizeHtmlContentType,
	removeGameSandboxPolicy,
	shouldTreatAsHtml,
} from '../html-mime.ts';
import { stripFragment } from './navigation.ts';

type FrameFetchState = {
	disposed: boolean;
	lastUrl: string | undefined;
	requestedUrl: string | undefined;
	topClient: ScramjetClient | undefined;
	requestError: string | undefined;
};

type FrameFetchInit = {
	frame: Frame;
	hooks: ManagedPlugin;
	element: HTMLIFrameElement;
	state: FrameFetchState;
};

export function topLevelNativeUrl(element: HTMLIFrameElement): string | undefined {
	try {
		const href = element.contentWindow?.location.href;
		if (!href || href === 'about:blank') return undefined;
		return href;
	} catch {
		return undefined;
	}
}

export function registerFetchHooks({ frame, hooks, element, state }: FrameFetchInit): void {
	const isTopLevelRequest = (
		rawClientUrl: URL | undefined,
		rawReferrer: string | null | undefined,
		clientUrl: string | undefined,
		referrer: string | null | undefined,
	): boolean => {
		const currentNative = topLevelNativeUrl(element);
		const currentSite = state.topClient?.url?.href;
		const same = (a: string | undefined, b: string | undefined) =>
			!!a && !!b && stripFragment(a) === stripFragment(b);

		if (rawClientUrl) {
			if (currentNative) return same(rawClientUrl.href, currentNative);
			if (clientUrl && currentSite) return same(clientUrl, currentSite);
			return false;
		}

		if (rawReferrer) {
			if (same(rawReferrer, currentNative)) return true;
			if (same(rawReferrer, window.location.href)) return true;
			if (rawReferrer.startsWith(frame.context.prefix.href)) return false;
		}

		const source = referrer || clientUrl;
		if (source) {
			if (currentSite) return same(source, currentSite);
			if (currentNative) {
				try {
					return same(source, $scramjet.unrewriteUrl(currentNative, frame.context));
				} catch {}
			}
			return false;
		}
		return !rawReferrer;
	};

	hooks.tap(frame.hooks.fetch.request, ({ request, parsed }, props) => {
		if (state.disposed) return;
		const href = parsed.url.href;
		const sourceUrl =
			parsed.referrer ||
			parsed.clientUrl?.href ||
			parsed.meta.initiatorOrigin ||
			state.lastUrl ||
			state.requestedUrl;
		const topLevel =
			parsed.destination === 'iframe'
				? parsed.isIframe
					? false
					: isTopLevelRequest(
							request.rawClientUrl,
							request.rawReferrer,
							parsed.clientUrl?.href,
							parsed.referrer,
						)
				: undefined;
		const adblockBlocked = adblockBlocksRequest(href, {
			sourceUrl: sourceUrl || undefined,
			destination: parsed.destination,
			isIframe: parsed.isIframe,
			topLevel,
		});
		if (adblockBlocked || isBlockedProxyUrl(href)) {
			props.earlyResponse = blockedProxyResponse() as unknown as typeof props.earlyResponse;
		}
	});

	hooks.tap(frame.hooks.fetch.response, ({ parsed }, props) => {
		if (state.disposed) return;
		const destination = parsed.destination;
		if (
			destination !== 'document' &&
			destination !== 'iframe' &&
			destination !== 'frame' &&
			destination !== 'embed' &&
			destination !== 'object'
		)
			return;
		const body = props.response.body;
		if (typeof body !== 'string') return;
		const contentType = (props.response.headers.get('content-type') ?? '').toLowerCase();
		if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml'))
			return;
		const css = adblockCosmeticStyle(parsed.url.href);
		if (!css) return;
		props.response.body = injectAdblockStyle(body, css);
	});

	hooks.tap(frame.hooks.fetch.preresponse, ({ parsed }, props) => {
		if (state.disposed) return;
		if (parsed.destination !== 'document' && parsed.destination !== 'iframe') return;
		let url: URL;
		try {
			url = new URL(parsed.url.href);
		} catch {
			return;
		}
		if (shouldTreatAsHtml(url, props.response.headers.get('content-type'))) {
			normalizeHtmlContentType(props.response.headers, props.response.rawHeaders);
			removeGameSandboxPolicy(url, props.response.headers, props.response.rawHeaders);
		}
	});

	hooks.tap(frame.hooks.error.request, ({ rawrequest, error }) => {
		const { destination, rawUrl } = rawrequest;
		if (
			destination !== 'document' &&
			(destination !== 'iframe' || new URL(rawUrl).searchParams.get('$iframe') === '1')
		)
			return;
		state.requestError = error instanceof Error ? error.message : String(error);
	});
}
