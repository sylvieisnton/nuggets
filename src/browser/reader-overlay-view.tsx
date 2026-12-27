import { For } from 'solid-js';
import { icon } from '../shared/icons';
import {
	maxReaderFontSize,
	minReaderFontSize,
	readerWidths,
	stepReaderFontSize,
	type ReaderSettings,
	type ReaderTheme,
	type ReaderWidth,
} from './reader';

export type ReaderHeading = { title: string; source: string; sourceHidden: boolean };

type ReaderViewProps = {
	settings: () => ReaderSettings;
	heading: () => ReaderHeading;
	onUpdate: (patch: Partial<ReaderSettings>) => void;
	onClose: () => void;
	scrollerRef: (element: HTMLElement) => void;
	contentRef: (element: HTMLElement) => void;
};

const readerWidthLabels: Record<ReaderWidth, string> = {
	narrow: 'Narrow',
	medium: 'Medium',
	wide: 'Wide',
};

const readerThemeLabels: Record<ReaderTheme, string> = {
	light: 'Light',
	sepia: 'Sepia',
	dark: 'Dark',
};

function ReaderOption(props: {
	label: string;
	name: string;
	title: string;
	pressed?: boolean;
	disabled?: boolean;
	action: () => void;
}) {
	return (
		<button
			type="button"
			class="reader-option"
			aria-pressed={props.pressed === true ? 'true' : 'false'}
			aria-label={props.name || undefined}
			title={props.title}
			disabled={props.disabled === true}
			onClick={() => props.action()}
		>
			{props.label}
		</button>
	);
}

export function ReaderView(props: ReaderViewProps) {
	const settings = () => props.settings();
	const heading = () => props.heading();
	const updateSettings = (patch: Partial<ReaderSettings>) => props.onUpdate(patch);
	return (
		<>
			<div class="reader-toolbar" role="toolbar" aria-label="Reader controls">
				<button
					type="button"
					class="reader-close"
					title="Exit reader mode (Esc)"
					aria-label="Exit reader mode"
					innerHTML={icon('x')}
					onClick={() => props.onClose()}
				/>
				<div class="reader-control-group" role="group" aria-label="Font size">
					<ReaderOption
						label="A−"
						name="Decrease font size"
						title="Decrease font size"
						disabled={settings().fontSize <= minReaderFontSize}
						action={() =>
							updateSettings({
								fontSize: stepReaderFontSize(settings().fontSize, -1),
							})
						}
					/>
					<span class="reader-font-size" aria-live="polite">
						{`${settings().fontSize}px`}
					</span>
					<ReaderOption
						label="A+"
						name="Increase font size"
						title="Increase font size"
						disabled={settings().fontSize >= maxReaderFontSize}
						action={() =>
							updateSettings({ fontSize: stepReaderFontSize(settings().fontSize, 1) })
						}
					/>
				</div>
				<div class="reader-control-group" role="group" aria-label="Reading width">
					<For each={Object.keys(readerWidths) as ReaderWidth[]}>
						{(width) => (
							<ReaderOption
								label={readerWidthLabels[width]}
								name=""
								title={`${readerWidthLabels[width]} width`}
								pressed={width === settings().width}
								action={() => updateSettings({ width })}
							/>
						)}
					</For>
				</div>
				<div class="reader-control-group" role="group" aria-label="Reader theme">
					<For each={['light', 'sepia', 'dark'] as ReaderTheme[]}>
						{(theme) => (
							<ReaderOption
								label={readerThemeLabels[theme]}
								name=""
								title={`${readerThemeLabels[theme]} theme`}
								pressed={theme === settings().theme}
								action={() => updateSettings({ theme })}
							/>
						)}
					</For>
				</div>
			</div>
			<div class="reader-scroll" ref={(element) => props.scrollerRef(element)}>
				<article class="reader-article">
					<h1 class="reader-title">{heading().title}</h1>
					<p class="reader-source" hidden={heading().sourceHidden}>
						{heading().source}
					</p>
					<div class="reader-content" ref={(element) => props.contentRef(element)} />
				</article>
			</div>
		</>
	);
}
