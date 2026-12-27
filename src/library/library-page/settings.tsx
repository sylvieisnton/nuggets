import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
	bookmarkExportGuide,
	maxBookmarkHtmlSizeLabel,
	type BookmarkImportResult,
} from '../bookmark-html';
import { icon } from '../../shared/icons';
import { sectionId, Card, FieldRow, Glyph, ToggleSwitch } from '../../pages/ui';
import { preferenceEnabled, setPreference, togglePreferences } from '../../shared/preferences';
import type { Library } from '../library-model';
import { librarySettings, openSettings, settingsTitles } from './config';

export function ImportCard(props: {
	result: BookmarkImportResult | undefined;
	onChooseFile: () => void;
}): JSX.Element {
	return (
		<section
			class="nuggets-page-card nuggets-page-import-card"
			data-section={sectionId('Import bookmarks')}
		>
			<h2 class="nuggets-page-group-title">Import bookmarks</h2>
			<p class="nuggets-page-import-description">
				{`Import bookmarks from an HTML file exported by Chrome, Edge, Firefox, or Safari. Drop a file anywhere on this page, or choose one (up to ${maxBookmarkHtmlSizeLabel}).`}
			</p>
			<div class="nuggets-page-import-drop">
				<Glyph name="upload" />
				<div class="nuggets-page-import-drop-copy">
					<strong>Drop a bookmarks HTML file here</strong>
					<span class="nuggets-page-import-drop-hint">
						Nested folders keep their hierarchy (up to 8 levels, 40 characters per
						folder name).
					</span>
				</div>
				<button
					type="button"
					class="nuggets-page-button"
					onClick={() => props.onChooseFile()}
				>
					<Glyph name="upload" />
					Choose file
				</button>
			</div>
			{props.result ? (
				<p class="nuggets-page-import-status" role="status" aria-live="polite">
					{props.result.message}
				</p>
			) : null}
			<div class="nuggets-page-import-guide">
				<h3>Where to find Export bookmarks</h3>
				<ul>
					<For each={bookmarkExportGuide}>
						{(guide) => (
							<li>
								<strong>{`${guide.browser}: `}</strong>
								{guide.steps}
							</li>
						)}
					</For>
				</ul>
			</div>
		</section>
	);
}

export function LibrarySettings(props: {
	page: Library;
	changed: () => void;
	children?: JSX.Element;
}): JSX.Element {
	const setting = () => librarySettings[props.page];
	const label = () => togglePreferences[setting().key].label;
	let details!: HTMLDetailsElement;
	return (
		<details
			ref={(element) => {
				details = element;
				element.open = openSettings.has(props.page);
			}}
			class="nuggets-page-disclosure"
			onToggle={() => {
				if (!details.isConnected) return;
				if (details.open) openSettings.add(props.page);
				else openSettings.delete(props.page);
			}}
		>
			<summary class="nuggets-page-disclosure-bar">
				<Glyph name="settings" />
				<span>{settingsTitles[props.page]}</span>
				<span
					class="nuggets-page-glyph nuggets-page-disclosure-chevron"
					aria-hidden="true"
					innerHTML={icon('down')}
				/>
			</summary>
			<div class="nuggets-page-disclosure-body">
				<Card title={setting().title}>
					<FieldRow label={label()} description={setting().description}>
						<ToggleSwitch
							label={label()}
							checked={preferenceEnabled(setting().key)}
							onchange={(checked) => {
								setPreference(setting().key, checked);
								props.changed();
							}}
						/>
					</FieldRow>
				</Card>
				{props.children}
			</div>
		</details>
	);
}
