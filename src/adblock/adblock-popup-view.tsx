import {
	adblockModes,
	adblockSiteHost,
	getAdblockSiteStats,
	type AdblockMode,
	type AdblockSiteStats,
} from './';
import { activeTabUrl, reload } from '../browser/browser';
import { icon } from '../shared/icons';
import { activeFrameDocument, PopupIcon } from '../shared/site-popup';

export function isWebUrl(url: string): boolean {
	return adblockSiteHost(url) !== '';
}

function siteStatsText(stats: AdblockSiteStats): string {
	if (stats.mode === 'off') return 'Filtering is disabled';
	if (stats.allowlisted) return 'Ad blocking is off on this site';
	const count = stats.blockedRequests;
	return `${count} ${count === 1 ? 'request' : 'requests'} blocked on this site`;
}

export function modeIndex(modeId: AdblockMode): number {
	return Math.max(
		0,
		adblockModes.findIndex((mode) => mode.id === modeId),
	);
}

type AdblockView = ReturnType<typeof readAdblockView>;

export function readAdblockView() {
	const stats = getAdblockSiteStats(activeTabUrl());
	const doc = activeFrameDocument();
	let pickerDisabled = false;
	let pickerTitle = 'Click an element on the page to hide it';
	if (stats.mode === 'off') {
		pickerDisabled = true;
		pickerTitle = 'Filtering is disabled';
	} else if (stats.allowlisted) {
		pickerDisabled = true;
		pickerTitle = 'Ad blocking is off on this site';
	} else if (!doc) {
		pickerDisabled = true;
		pickerTitle = 'Open a website to remove an element';
	}
	return {
		stats,
		blocking: stats.mode !== 'off' && !stats.allowlisted && Boolean(stats.host),
		pickerDisabled,
		pickerTitle,
	};
}

function ActionButton(props: {
	symbol: string;
	label: string;
	title?: string;
	disabled?: boolean;
	action: () => void;
}) {
	return (
		<button
			type="button"
			class="adblock-action"
			title={props.title}
			disabled={props.disabled === true}
			onClick={() => props.action()}
		>
			<PopupIcon name={props.symbol} />
			<span class="adblock-action-label">{props.label}</span>
		</button>
	);
}

export function AdblockView(props: {
	view: AdblockView;
	mode: AdblockMode;
	bindSlider: (slider: HTMLInputElement) => void;
	selectMode: (index: number) => void;
	toggleBlocking: () => void;
	pickElement: () => void;
	createCustomFilter: () => void;
	reportIssue: () => void;
	openSettings: () => void;
}) {
	const index = () => modeIndex(props.mode);
	const modeLabel = () => adblockModes[index()]?.label ?? props.mode;
	const progress = () =>
		adblockModes.length > 1 ? (index() / (adblockModes.length - 1)) * 100 : 0;
	return (
		<>
			<div class="adblock-header">
				<span class="adblock-host">{props.view.stats.host || 'No website'}</span>
			</div>
			<button
				type="button"
				class="adblock-power"
				disabled={props.view.stats.mode === 'off' || !props.view.stats.host}
				aria-pressed={props.view.blocking ? 'true' : 'false'}
				onClick={() => props.toggleBlocking()}
			>
				<PopupIcon name="power" />
				<span class="adblock-power-label">Blocking on this site</span>
				<span class="adblock-power-state">{props.view.blocking ? 'On' : 'Off'}</span>
			</button>
			<p class="adblock-stats" role="status" aria-live="polite">
				{siteStatsText(props.view.stats)}
			</p>
			<div class="adblock-mode">
				<input
					ref={(element) => props.bindSlider(element)}
					class="adblock-mode-slider"
					type="range"
					min="0"
					max={String(adblockModes.length - 1)}
					step="1"
					aria-label="Filtering mode"
					aria-valuetext={modeLabel()}
					style={{ '--adblock-mode-progress': `${progress()}%` }}
					onInput={(event) => props.selectMode(Number(event.currentTarget.value))}
					onChange={() => {
						if (isWebUrl(activeTabUrl())) reload();
					}}
				/>
				<div class="adblock-mode-info">
					<span class="adblock-mode-caption">filtering mode</span>
					<span class="adblock-mode-label">{modeLabel()}</span>
				</div>
			</div>
			<div class="popup-separator" />
			<div class="adblock-section-title">On this website</div>
			<div class="adblock-actions">
				<ActionButton
					symbol="eraser"
					label="Remove an element"
					title={props.view.pickerTitle}
					disabled={props.view.pickerDisabled}
					action={props.pickElement}
				/>
				<ActionButton
					symbol="filter"
					label="Create a custom filter"
					action={props.createCustomFilter}
				/>
				<ActionButton symbol="message" label="Report an issue" action={props.reportIssue} />
			</div>
			<div class="adblock-footer">
				<button
					type="button"
					class="adblock-settings"
					title="Adblock settings"
					aria-label="Adblock settings"
					innerHTML={icon('settings')}
					onClick={() => props.openSettings()}
				/>
			</div>
		</>
	);
}
