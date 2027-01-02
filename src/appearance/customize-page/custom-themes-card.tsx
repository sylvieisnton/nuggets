import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Button, Card } from '../../pages/ui';
import { maxThemeNameLength } from '../custom-themes';
import type { ThemeDefinition } from '../theme-presets';
import { defaultImagePlaceholder } from '../wallpaper';
import type { Draft } from './draft';
import { ThemeField, ThemeItem } from './fields';
import type { CustomizeRefs, CustomizeViewState } from './state';
import { routes } from '../../pages/routes';

type CustomThemesCardProps = {
	view: () => CustomizeViewState;
	draft: () => Draft;
	status: () => string;
	initialDraft: Draft;
	refs: CustomizeRefs;
	onUseTheme: (name: string) => void;
	onEditTheme: (theme: ThemeDefinition) => void;
	onExportTheme: (theme: ThemeDefinition) => void;
	onDeleteTheme: (theme: ThemeDefinition) => void;
	onExportAll: () => void;
	onImport: () => void;
	onStartNew: () => void;
	onNameInput: (value: string) => void;
	onBackgroundInput: (value: string) => void;
	onImageInput: (value: string) => void;
	onAccentInput: (value: string) => void;
	onSave: () => void;
};

export function CustomThemesCard(props: CustomThemesCardProps): JSX.Element {
	return (
		<Card title={routes.customize.cards.customThemes}>
			<p class="nuggets-page-hint" hidden={!props.view().saved.length}>
				Saved custom themes appear in the Theme menu. Select one to use it, or edit it
				below.
			</p>
			<div class="nuggets-page-theme-list" hidden={!props.view().saved.length}>
				<For each={props.view().saved}>
					{(theme) => (
						<ThemeItem
							theme={theme}
							scheme={props.view().scheme}
							active={theme.name === props.view().activeName}
							onUse={() => props.onUseTheme(theme.name)}
							onEdit={() => props.onEditTheme(theme)}
							onExport={() => props.onExportTheme(theme)}
							onDelete={() => props.onDeleteTheme(theme)}
						/>
					)}
				</For>
			</div>
			<p class="nuggets-page-custom-theme-empty" hidden={props.view().saved.length > 0}>
				No custom themes yet.
			</p>
			<div class="nuggets-page-data-transfer">
				<button
					type="button"
					class="nuggets-page-button"
					disabled={!props.view().saved.length}
					onClick={() => props.onExportAll()}
				>
					Export custom themes
				</button>
				<Button
					className="nuggets-page-button"
					label="Import themes"
					action={() => props.refs.importInput.click()}
				/>
				<input
					ref={(element) => {
						props.refs.importInput = element;
					}}
					type="file"
					accept=".json,application/json"
					hidden
					aria-label="Import custom themes file"
					onChange={() => props.onImport()}
				/>
			</div>
			<section class="nuggets-page-custom-theme" aria-label="Custom theme editor">
				<div class="nuggets-page-custom-theme-head">
					<h3 class="nuggets-page-custom-theme-title">
						{props.draft().editingName
							? `Edit ${props.draft().editingName}`
							: 'New custom theme'}
					</h3>
					<button
						type="button"
						class="nuggets-page-button"
						hidden={
							!props.draft().editingName &&
							!props.draft().name &&
							!props.draft().image &&
							!props.draft().imageData
						}
						onClick={() => props.onStartNew()}
					>
						New theme
					</button>
				</div>
				<ThemeField label="Theme name">
					<input
						ref={(element) => {
							props.refs.nameInput = element;
							element.value = props.initialDraft.name;
						}}
						type="text"
						placeholder="My theme"
						maxlength={maxThemeNameLength}
						aria-label="Theme name"
						onInput={(event) => props.onNameInput(event.currentTarget.value)}
					/>
				</ThemeField>
				<ThemeField label="Background color">
					<input
						ref={(element) => {
							props.refs.backgroundInput = element;
							element.value = props.initialDraft.background;
						}}
						type="color"
						aria-label="Background color"
						onInput={(event) => props.onBackgroundInput(event.currentTarget.value)}
					/>
				</ThemeField>
				<ThemeField label="Background image URL">
					<input
						ref={(element) => {
							props.refs.imageInput = element;
						}}
						type="text"
						placeholder={defaultImagePlaceholder}
						aria-label="Background image URL"
						onChange={(event) => props.onImageInput(event.currentTarget.value)}
					/>
				</ThemeField>
				<ThemeField label="Accent color">
					<input
						ref={(element) => {
							props.refs.accentInput = element;
							element.value = props.initialDraft.accent;
						}}
						type="color"
						aria-label="Accent color"
						onInput={(event) => props.onAccentInput(event.currentTarget.value)}
					/>
				</ThemeField>
				<div class="nuggets-page-custom-theme-actions">
					<Button
						className="nuggets-page-primary"
						label="Save custom theme"
						action={props.onSave}
					/>
					<p class="nuggets-page-custom-theme-status" role="status" aria-live="polite">
						{props.status()}
					</p>
				</div>
			</section>
		</Card>
	);
}
