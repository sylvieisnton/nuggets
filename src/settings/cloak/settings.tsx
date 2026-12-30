import { createSignal, onSettled } from 'solid-js';
import { render } from '@solidjs/web';
import { leaveConfirmEnabled, leaveConfirmKey } from '../leave-guard';
import { sectionId, FieldCopy, FieldRow, SelectControl, ToggleSwitch } from '../../pages/ui';
import { storage } from '../../shared/storage';
import {
	cloakPanicComboKey,
	cloakPanicEnabledKey,
	cloakPanicUrlKey,
	cloakPresets,
	cloakTabAwayOnlyKey,
	cloakTabDisguiseKey,
	cloakTabPresetKey,
	cloakTabSiteIconKey,
	cloakTabSiteUrlKey,
	cloakTabTitleKey,
	customPresetId,
	customPresetLabel,
	defaultPanicUrl,
	readCloakSiteUrl,
	readTabDisguiseSettings,
	validatePanicUrl,
	type TabDisguiseSettings,
} from './model';
import { comboDisplay, comboFromEvent, isModifierOnly, setCapturingCombo } from './combo';
import { readPanicKeyConfig } from './panic';
import { fetchSiteDisguise } from './site';
import { applyCloak } from './tab-disguise';
import { canOpenAboutBlank, openInAboutBlank } from './about-blank';
import { routes } from '../../pages/routes';

type CloakPresetSelection = TabDisguiseSettings['preset'];

export function CloakSettings(props: { changed: () => void }) {
	const disguise = readTabDisguiseSettings();
	const panic = readPanicKeyConfig();
	const [status, setStatus] = createSignal('');
	const [presetId, setPresetId] = createSignal<CloakPresetSelection>(disguise.preset);
	const [siteLoading, setSiteLoading] = createSignal(false);
	const [combo, setCombo] = createSignal(panic.combo);
	const [capturing, setCapturing] = createSignal(false);
	const [urlInvalid, setUrlInvalid] = createSignal(false);
	let comboButton!: HTMLButtonElement;
	let urlInput!: HTMLInputElement;
	let siteUrlInput!: HTMLInputElement;
	let listening = false;
	let disposed = false;

	const presetLabel = (id: CloakPresetSelection): string =>
		id === customPresetId
			? customPresetLabel
			: (cloakPresets.find((preset) => preset.id === id)?.label ?? cloakPresets[0].label);
	const presetChoices = [...cloakPresets.map((preset) => preset.label), customPresetLabel];
	const releaseCapture = () => {
		if (!listening) return;
		listening = false;
		setCapturingCombo(false);
		window.removeEventListener('keydown', onCaptureKey, true);
	};
	const stopCapture = () => {
		releaseCapture();
		setCapturing(false);
	};
	const startCapture = () => {
		if (listening) return;
		listening = true;
		setCapturingCombo(true);
		setCapturing(true);
		setStatus(
			'Press a key combination with Ctrl, Alt, Cmd, or a function key. Press Escape to cancel.',
		);
		window.addEventListener('keydown', onCaptureKey, true);
		comboButton.focus();
	};
	function onCaptureKey(event: KeyboardEvent): void {
		if (!listening) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.repeat) return;
		if (
			event.key === 'Escape' &&
			!event.ctrlKey &&
			!event.altKey &&
			!event.shiftKey &&
			!event.metaKey
		) {
			stopCapture();
			setStatus('Panic key not changed.');
			comboButton.focus();
			return;
		}
		if (isModifierOnly(event)) {
			setStatus('Hold a modifier and press another key.');
			return;
		}
		const next = comboFromEvent(event);
		if (!next) {
			setStatus('Include Ctrl, Alt, Cmd, or use a function key.');
			return;
		}
		setCombo(next);
		storage[cloakPanicComboKey] = next;
		stopCapture();
		setStatus(`Panic key set to ${comboDisplay(next)}.`);
		comboButton.focus();
		props.changed();
	}
	onSettled(() => () => {
		disposed = true;
		releaseCapture();
	});

	const copySite = async () => {
		if (siteLoading()) return;
		setSiteLoading(true);
		setStatus('Looking up the site...');
		const editable = () =>
			JSON.stringify([
				siteUrlInput.value,
				presetId(),
				storage[cloakTabPresetKey],
				storage[cloakTabTitleKey],
				storage[cloakTabSiteIconKey],
			]);
		const before = editable();
		try {
			const result = await fetchSiteDisguise(siteUrlInput.value);
			if (disposed) return;
			if (editable() !== before) {
				setStatus('Settings changed during the lookup, so nothing was copied.');
				return;
			}
			storage[cloakTabPresetKey] = customPresetId;
			storage[cloakTabTitleKey] = result.title;
			storage[cloakTabSiteUrlKey] = result.url;
			siteUrlInput.value = result.url;
			if (result.icon) storage[cloakTabSiteIconKey] = result.icon;
			else delete storage[cloakTabSiteIconKey];
			applyCloak();
			props.changed();
			setStatus(
				result.icon
					? `Copied the title and icon from ${result.url}`
					: `Copied the title from ${result.url}, but no icon was found. Using the default icon.`,
			);
		} catch (error) {
			if (disposed) return;
			setStatus(error instanceof Error ? error.message : 'Could not copy from that site.');
		} finally {
			if (!disposed) setSiteLoading(false);
		}
	};

	const saveUrl = () => {
		const raw = urlInput.value.trim();
		if (!raw) {
			delete storage[cloakPanicUrlKey];
			setUrlInvalid(false);
			urlInput.value = defaultPanicUrl;
			setStatus('Panic URL reset to the default.');
			props.changed();
			return;
		}
		const valid = validatePanicUrl(raw);
		if (!valid) {
			setUrlInvalid(true);
			setStatus('Enter a valid http:// or https:// URL.');
			return;
		}
		setUrlInvalid(false);
		urlInput.value = valid;
		storage[cloakPanicUrlKey] = valid;
		setStatus(`Panic URL set to ${valid}`);
		props.changed();
	};

	return (
		<>
			<FieldRow
				label="Open in about:blank"
				tag="div"
				description="Reopen Nuggets in a blank tab and send this one to the panic URL. The tab uses your disguise preset."
			>
				<button
					type="button"
					class="nuggets-page-button"
					disabled={!canOpenAboutBlank()}
					onClick={() => openInAboutBlank()}
				>
					Open
				</button>
			</FieldRow>
			<FieldRow
				label="Tab disguise"
				tag="div"
				description="Replace the browser-tab title and icon for the Nuggets page."
			>
				<ToggleSwitch
					label="Tab disguise"
					checked={disguise.enabled}
					onchange={(checked) => {
						storage[cloakTabDisguiseKey] = checked ? 'on' : 'off';
						applyCloak();
						props.changed();
					}}
				/>
			</FieldRow>
			<FieldRow label="Tab disguise preset" tag="div">
				<SelectControl
					label="Tab disguise preset"
					choices={presetChoices}
					value={presetLabel(presetId())}
					onchange={(value) => {
						const id: CloakPresetSelection =
							value === customPresetLabel
								? customPresetId
								: (cloakPresets.find((preset) => preset.label === value)?.id ??
									cloakPresets[0].id);
						setPresetId(id);
						if (id === customPresetId && !readCloakSiteUrl()) return;
						storage[cloakTabPresetKey] = id;
						applyCloak();
						props.changed();
					}}
				/>
			</FieldRow>
			<div class="nuggets-page-field" hidden={presetId() !== customPresetId}>
				<FieldCopy
					label="Copy from a site"
					description="Reads the page title and icon through the proxy."
				/>
				<div class="nuggets-page-cloak-controls">
					<input
						ref={(element) => {
							siteUrlInput = element;
							element.value = readCloakSiteUrl();
							element.spellcheck = false;
						}}
						class="nuggets-page-cloak-input"
						type="text"
						aria-label="Site URL"
						autocomplete="off"
						inputmode="url"
						placeholder="https://example.com/"
						onKeyDown={(event) => {
							if (event.key === 'Enter') {
								event.preventDefault();
								void copySite();
							}
						}}
					/>
					<button
						type="button"
						class="nuggets-page-button"
						disabled={siteLoading()}
						aria-busy={siteLoading() ? 'true' : undefined}
						onClick={() => void copySite()}
					>
						Copy from site
					</button>
				</div>
			</div>
			<FieldRow
				label="Only when I switch away"
				tag="div"
				description="Show the disguise only while the window is in the background."
			>
				<ToggleSwitch
					label="Only when I switch away"
					checked={disguise.awayOnly}
					onchange={(checked) => {
						storage[cloakTabAwayOnlyKey] = checked ? 'on' : 'off';
						applyCloak();
						props.changed();
					}}
				/>
			</FieldRow>
			<FieldRow
				label="Confirm before leaving"
				tag="div"
				description="Ask before closing or reloading Nuggets. The panic key never asks."
			>
				<ToggleSwitch
					label="Confirm before leaving"
					checked={leaveConfirmEnabled()}
					onchange={(checked) => {
						storage[leaveConfirmKey] = checked ? 'on' : 'off';
						props.changed();
					}}
				/>
			</FieldRow>
			<FieldRow
				label="Panic key"
				tag="div"
				description="Leave immediately when a key combination is pressed."
			>
				<ToggleSwitch
					label="Panic key"
					checked={panic.enabled}
					onchange={(checked) => {
						storage[cloakPanicEnabledKey] = checked ? 'on' : 'off';
						props.changed();
					}}
				/>
			</FieldRow>
			<FieldRow
				label="Panic key combo"
				tag="div"
				description="Click, then press a key combination with Ctrl, Alt, Cmd, or a function key."
			>
				<div class="nuggets-page-cloak-controls">
					<button
						ref={(element) => {
							comboButton = element;
						}}
						type="button"
						class="nuggets-page-button"
						aria-label="Set panic key combo"
						aria-pressed={capturing() ? 'true' : 'false'}
						onClick={startCapture}
					>
						{capturing()
							? 'Press keys...'
							: combo()
								? comboDisplay(combo()!)
								: 'Set combo'}
					</button>
				</div>
			</FieldRow>
			<FieldRow
				label="Panic URL"
				tag="div"
				description="Must be an http:// or https:// address. Opens with location.replace."
			>
				<div class="nuggets-page-cloak-controls">
					<input
						ref={(element) => {
							urlInput = element;
							element.value = storage[cloakPanicUrlKey] ?? defaultPanicUrl;
							element.spellcheck = false;
						}}
						class="nuggets-page-cloak-input"
						type="url"
						aria-label="Panic URL"
						autocomplete="off"
						placeholder="https://example.com/"
						aria-invalid={urlInvalid() ? 'true' : undefined}
						onInput={() => setUrlInvalid(false)}
					/>
					<button type="button" class="nuggets-page-button" onClick={saveUrl}>
						Save URL
					</button>
				</div>
			</FieldRow>
			<p class="nuggets-page-hint nuggets-page-cloak-status" role="status" aria-live="polite">
				{status()}
			</p>
		</>
	);
}

export function renderCloakSettings(
	changed: () => void,
	onDispose: (cleanup: () => void) => void = () => {},
): HTMLElement {
	const group = document.createElement('section');
	group.className = 'nuggets-page-card nuggets-page-cloak';
	group.dataset.section = sectionId(routes.settings.cards.privacy);
	const dispose = render(
		() => (
			<>
				<h2 class="nuggets-page-group-title">{routes.settings.cards.privacy}</h2>
				<CloakSettings changed={changed} />
			</>
		),
		group,
	);
	onDispose(dispose);
	return group;
}
