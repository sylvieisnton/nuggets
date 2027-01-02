import { createSignal } from 'solid-js';
import { render } from '@solidjs/web';
import { readAdblockAllowlist, setAdblockAllowlisted, subscribeAdblock } from '../adblock';
import {
	activeTabMuted,
	activeTabUrl,
	currentZoom,
	reload,
	setActiveMuted,
	setActiveZoom,
} from '../browser/browser';
import { icon } from '../shared/icons';
import { effectiveSiteSettings, siteControlAvailability } from './private-site-controls';
import { isSiteUrl, resetSiteSettings, setSiteMuted, siteSettings } from './site-settings';
import { activeTabIsPrivate } from '../tabs/private';
import { clearSiteData } from './site-data';
import { defaultZoom, nextZoom, zoomLabel } from './zoom';
import { createSitePopupController, PopupIcon, type SitePopupContent } from '../shared/site-popup';
import './site-settings-popup.scss';
import { notify } from '../shared/utils';

function currentSiteSettings(url: string) {
	return effectiveSiteSettings(
		siteSettings(url),
		{ zoom: currentZoom(), muted: activeTabMuted() },
		activeTabIsPrivate(),
	);
}

type SiteView = ReturnType<typeof readSiteView>;

function readSiteView() {
	const isPrivate = activeTabIsPrivate();
	const state = currentSiteSettings(activeTabUrl());
	return {
		isPrivate,
		availability: siteControlAvailability(isPrivate),
		state,
		hasSite: Boolean(state.host),
	};
}

function stepZoom(direction: 1 | -1, refresh: () => void): void {
	const state = currentSiteSettings(activeTabUrl());
	if (!state.host) return;
	const next = nextZoom(state.zoom, direction);
	if (next === state.zoom) return;
	setActiveZoom(next);
	refresh();
}

function toggleSound(refresh: () => void): void {
	const url = activeTabUrl();
	const availability = siteControlAvailability(activeTabIsPrivate());
	const state = currentSiteSettings(url);
	if (!state.host) return;
	const next = !state.muted;
	if (availability.persist && !setSiteMuted(url, next)) {
		notify('Could not save site settings.');
		return;
	}
	setActiveMuted(next);
	refresh();
	notify(next ? `Sound muted on ${state.host}` : `Sound unmuted on ${state.host}`);
}

function toggleAdblock(refresh: () => void): void {
	const url = activeTabUrl();
	const state = currentSiteSettings(url);
	if (!state.host) return;
	if (activeTabIsPrivate()) {
		notify('Ad blocking cannot be changed in private tabs.');
		return;
	}
	const nextOn = !state.adblockEnabled;
	try {
		setAdblockAllowlisted(url, !nextOn);
	} catch {
		notify('Could not update ad blocking for this site.');
		return;
	}
	refresh();
	notify(
		nextOn ? `Ad blocking enabled on ${state.host}` : `Ad blocking disabled on ${state.host}`,
	);
	if (isSiteUrl(url)) reload();
}

function resetSite(refresh: () => void): void {
	const url = activeTabUrl();
	const state = currentSiteSettings(url);
	if (!state.host) return;
	if (activeTabIsPrivate()) {
		notify('Site settings cannot be reset in private tabs.');
		return;
	}
	const allowlistBefore = JSON.stringify(readAdblockAllowlist());
	const ok = resetSiteSettings(url);
	const allowlistChanged = JSON.stringify(readAdblockAllowlist()) !== allowlistBefore;
	setActiveZoom(defaultZoom);
	setActiveMuted(false);
	refresh();
	notify(
		ok
			? `Reset site settings for ${state.host}`
			: 'Could not reset every site setting for this site.',
	);
	if (allowlistChanged) reload();
}

const privateNoteId = 'site-settings-private-note';

async function clearData(): Promise<void> {
	const url = activeTabUrl();
	const host = URL.parse(url)?.hostname;
	if (!host || !isSiteUrl(url)) return;
	const cleared = await clearSiteData(host);
	notify(
		cleared ? `Cleared site data for ${host}` : `Could not clear all site data for ${host}.`,
	);
	if (activeTabUrl() === url) reload();
}

function SiteSettingsView(props: { view: SiteView; refresh: () => void }) {
	const [armedHost, setArmedHost] = createSignal('');
	const armed = () => props.view.hasSite && armedHost() === props.view.state.host;
	const onClearData = () => {
		if (!armed()) {
			setArmedHost(props.view.state.host);
			return;
		}
		setArmedHost('');
		void clearData();
	};
	const zoomDisabled = (direction: 1 | -1) =>
		!props.view.hasSite || nextZoom(props.view.state.zoom, direction) === props.view.state.zoom;
	const describedBy = () => (props.view.isPrivate ? privateNoteId : undefined);
	return (
		<>
			<div class="site-settings-header">
				<span class="site-settings-host">
					{props.view.hasSite ? props.view.state.host : 'No website'}
				</span>
			</div>
			<p class="site-settings-note" id={privateNoteId} hidden={!props.view.isPrivate}>
				Private tab: changes apply only to this tab and are not saved.
			</p>
			<div class="site-settings-row">
				<span class="site-settings-label">Zoom</span>
				<div class="site-settings-zoom">
					<button
						type="button"
						class="site-settings-step"
						title="Zoom out"
						aria-label="Zoom out"
						disabled={zoomDisabled(-1)}
						innerHTML={icon('zoom-out')}
						onClick={() => stepZoom(-1, props.refresh)}
					/>
					<span class="site-settings-zoom-value" aria-live="polite">
						{zoomLabel(props.view.state.zoom)}
					</span>
					<button
						type="button"
						class="site-settings-step"
						title="Zoom in"
						aria-label="Zoom in"
						disabled={zoomDisabled(1)}
						innerHTML={icon('zoom-in')}
						onClick={() => stepZoom(1, props.refresh)}
					/>
				</div>
			</div>
			<button
				type="button"
				class="site-settings-toggle"
				disabled={!props.view.hasSite}
				aria-pressed={props.view.state.muted ? 'true' : 'false'}
				onClick={() => toggleSound(props.refresh)}
			>
				<PopupIcon name={props.view.state.muted ? 'volume-x' : 'volume'} />
				<span class="site-settings-toggle-label">Mute sound</span>
				<span class="site-settings-toggle-state">
					{props.view.state.muted ? 'Muted' : 'Off'}
				</span>
			</button>
			<button
				type="button"
				class="site-settings-toggle"
				disabled={!props.view.hasSite || !props.view.availability.canToggleAdblock}
				aria-pressed={props.view.state.adblockEnabled ? 'true' : 'false'}
				title={props.view.isPrivate ? 'Ad blocking cannot be changed in private tabs.' : ''}
				aria-describedby={describedBy()}
				onClick={() => toggleAdblock(props.refresh)}
			>
				<PopupIcon name={props.view.state.adblockEnabled ? 'shield' : 'shield-off'} />
				<span class="site-settings-toggle-label">Block ads</span>
				<span class="site-settings-toggle-state">
					{props.view.state.adblockEnabled ? 'On' : 'Off'}
				</span>
			</button>
			<div class="popup-separator" />
			<button
				type="button"
				class="site-settings-reset"
				disabled={!props.view.hasSite || !props.view.availability.canReset}
				title={props.view.isPrivate ? 'Site settings cannot be reset in private tabs.' : ''}
				aria-describedby={describedBy()}
				onClick={() => resetSite(props.refresh)}
			>
				<PopupIcon name="rotate-ccw" />
				<span>Reset for this site</span>
			</button>
			<button
				type="button"
				class="site-settings-reset"
				disabled={!props.view.hasSite}
				title="Signs you out of this site and deletes its saved data, including game saves."
				onClick={onClearData}
			>
				<PopupIcon name="eraser" />
				<span aria-live="polite">
					{armed() ? 'Click again to clear' : 'Clear cookies and site data'}
				</span>
			</button>
		</>
	);
}

function mountSiteSettingsPopup(panel: HTMLElement, isDestroyed: () => boolean): SitePopupContent {
	const [view, setView] = createSignal(readSiteView());
	const refresh = () => {
		if (!isDestroyed()) setView(readSiteView());
	};
	const dispose = render(() => <SiteSettingsView view={view()} refresh={refresh} />, panel);
	const subscribe = () => subscribeAdblock(() => refresh());
	return { refresh, subscribe, dispose };
}

const siteSettingsPopup = createSitePopupController({
	id: 'site-settings-popup',
	className: 'site-settings-popup',
	label: 'Site settings',
	mount: mountSiteSettingsPopup,
});

export function toggleSiteSettingsPopup(anchor: HTMLElement): void {
	siteSettingsPopup.toggle(anchor);
}

export function syncSiteSettingsButton(button: HTMLElement): void {
	if (!button) return;
	const state = currentSiteSettings(activeTabUrl());
	button.classList.toggle('site-settings-active', state.customized);
	const label = state.host ? `Site settings for ${state.host}` : 'Site settings';
	button.title = label;
	button.setAttribute('aria-label', label);
}

export function initSiteSettingsPopup(): void {
	const button = document.getElementById('site-settings');
	if (!button) return;
	button.addEventListener('click', () => toggleSiteSettingsPopup(button));
	window.addEventListener('pagechange', () => syncSiteSettingsButton(button));
	window.addEventListener('pagetitle', () => syncSiteSettingsButton(button));
	syncSiteSettingsButton(button);
}
