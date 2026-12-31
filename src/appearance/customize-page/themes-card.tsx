import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Button, Card, Glyph } from '../../pages/ui';
import { bundledAsset } from '../../shared/bundled-asset';
import { ThemeGallery } from '../theme-gallery-view';
import { ThemeModeControl } from '../theme-mode-control';
import { wallpaperControls } from '../wallpaper';
import { bundledWallpapers } from './background-image';
import { ThemeField } from './fields';
import type { CustomizeRefs, CustomizeViewState } from './state';
import { routes } from '../../pages/routes';

type ThemesCardProps = {
	compact: boolean | undefined;
	view: () => CustomizeViewState;
	controls: ReturnType<typeof wallpaperControls>;
	imageNote: () => string;
	refs: CustomizeRefs;
	onSelectTheme: (name: string) => void;
	onModeChange: () => void;
	onBundledWallpaperChange: () => void;
	onUploadImage: () => void;
};

export function ThemesCard(props: ThemesCardProps): JSX.Element {
	return (
		<Card title={routes.customize.cards.themes}>
			<ThemeField label="Theme" rowClass="theme-gallery-row">
				<ThemeGallery
					compact={props.compact}
					items={props.view().items}
					scheme={props.view().scheme}
					activeName={props.view().activeName}
					onSelect={props.onSelectTheme}
				/>
			</ThemeField>
			<ThemeField label="Mode">
				<ThemeModeControl mode={props.view().mode} onChange={props.onModeChange} />
			</ThemeField>
			<ThemeField label="Background">{props.controls.mode}</ThemeField>
			<ThemeField label="Background image URL" hidden={!props.view().showImageRow}>
				<div class="nuggets-page-data-image-controls">
					{props.controls.image}
					<div class="nuggets-page-data-image-actions">
						<Button
							part="button"
							label="Upload image"
							action={() => props.refs.imageFileInput.click()}
						/>
						<select
							ref={(element) => {
								props.refs.bundledSelect = element;
							}}
							aria-label="Bundled wallpaper"
							onChange={props.onBundledWallpaperChange}
						>
							<option value="">Bundled wallpaper</option>
							<For each={bundledWallpapers}>
								{(wallpaper) => (
									<option value={wallpaper.image}>{wallpaper.name}</option>
								)}
							</For>
						</select>
					</div>
					<p class="nuggets-page-data-image-status" role="status" aria-live="polite">
						{props.imageNote()}
					</p>
					<input
						ref={(element) => {
							props.refs.imageFileInput = element;
						}}
						type="file"
						accept="image/*"
						hidden
						aria-label="Upload background image"
						onChange={props.onUploadImage}
					/>
				</div>
			</ThemeField>
			<ThemeField label="Solid color" hidden={!props.view().showColorRow}>
				{props.controls.color}
			</ThemeField>
			<div
				ref={(element) => {
					props.refs.preview = element;
				}}
				class="nuggets-page-preview"
				role="img"
				aria-label="New tab preview"
			>
				<div class="nuggets-page-preview-center">
					<div class="nuggets-page-preview-brand">
						<img src={bundledAsset('/nuggets.png')} alt="" />
						Nuggets
					</div>
					<div class="nuggets-page-preview-search">
						<Glyph name="search" />
						<span>Search or enter URL</span>
						<span class="nuggets-page-preview-go">
							<Glyph name="right" />
						</span>
					</div>
					<div class="nuggets-page-preview-shortcuts" hidden={!props.view().tiles}>
						<For each={[0, 1, 2, 3]}>
							{() => (
								<span class="nuggets-page-preview-shortcut">
									<Glyph name="globe" />
								</span>
							)}
						</For>
					</div>
				</div>
				<div class="nuggets-page-preview-footer">
					<span
						ref={(element) => {
							props.refs.clock = element;
						}}
						class="nuggets-page-preview-clock"
						hidden={!props.view().clock}
					/>
					<span class="nuggets-page-preview-customize">
						<Glyph name="paintbrush" />
						Customize
					</span>
				</div>
			</div>
		</Card>
	);
}
