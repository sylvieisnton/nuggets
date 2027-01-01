import './theme-gallery.scss';
import { createMemo, createSignal, For, onSettled, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { bundledAsset } from '../shared/bundled-asset';
import { icon } from '../shared/icons';
import { needsProxy } from './theme-background';
import { gallerySignature, resolveThemePreviewImage, type ThemeGalleryItem } from './theme-gallery';
import { resolveChrome, themeForScheme, type ThemeScheme } from './theme-presets';

let gallerySequence = 0;

const groups = [
	{ label: 'Included', id: 'included', custom: false },
	{ label: 'Custom', id: 'custom', custom: true },
] as const;

type ThemeGalleryProps = {
	compact?: boolean;
	items: readonly ThemeGalleryItem[];
	scheme: ThemeScheme;
	activeName: string;
	onSelect: (name: string) => void;
};

function PreviewImage(props: { source: string }): JSX.Element {
	let image!: HTMLImageElement;
	const [failed, setFailed] = createSignal(false);
	onSettled(() => {
		const source = props.source;
		if (!needsProxy(source)) return;
		void resolveThemePreviewImage(source).then((resolved) => {
			if (resolved) image.src = resolved;
			else setFailed(true);
		});
	});
	return (
		<Show when={!failed()}>
			<img
				ref={(element) => {
					image = element;
					element.draggable = false;
					element.referrerPolicy = 'no-referrer';
					if (!needsProxy(props.source)) element.src = bundledAsset(props.source);
				}}
				loading="lazy"
				decoding="async"
				alt=""
			/>
		</Show>
	);
}

function ThemeCard(props: {
	item: ThemeGalleryItem;
	scheme: ThemeScheme;
	active: boolean;
	focusable: boolean;
	onSelect: (name: string) => void;
}): JSX.Element {
	const theme = createMemo(() => themeForScheme(props.item.theme, props.scheme));
	const chrome = createMemo(() =>
		resolveChrome(theme(), theme().background.color, theme().accent),
	);
	return (
		<button
			type="button"
			class={['nuggets-page-theme-card', { active: props.active }]}
			role="radio"
			aria-checked={props.active ? 'true' : 'false'}
			aria-label={props.item.custom ? `${props.item.name}, custom theme` : props.item.name}
			data-theme={props.item.name}
			tabindex={props.focusable ? 0 : -1}
			style={{
				'--theme-preview-strip': chrome().strip,
				'--theme-preview-surface': chrome().surface,
				'--theme-preview-well': chrome().well,
				'--theme-preview-line': chrome().line,
				'--theme-preview-text': chrome().text,
				'--theme-preview-muted': chrome().muted,
				'--theme-preview-accent': theme().accent,
				'--theme-preview-color': theme().background.color,
				'--theme-preview-overlay': theme().background.overlay,
			}}
			onClick={() => props.onSelect(props.item.name)}
		>
			<span class="nuggets-page-theme-card-frame" aria-hidden="true">
				<span class="nuggets-page-theme-card-chrome">
					<span class="nuggets-page-theme-card-dots">
						<i />
						<i />
						<i />
					</span>
					<span class="nuggets-page-theme-card-address" />
				</span>
				<span class="nuggets-page-theme-card-wallpaper">
					<Show when={theme().background.image} keyed>
						{(source) => <PreviewImage source={source} />}
					</Show>
					<Show when={theme().background.overlay}>
						<span class="nuggets-page-theme-card-overlay" />
					</Show>
					<span class="nuggets-page-theme-card-accent" />
				</span>
			</span>
			<span class="nuggets-page-theme-card-label">
				<span class="nuggets-page-theme-card-name">{props.item.name}</span>
				<span
					class="nuggets-page-glyph nuggets-page-theme-card-check"
					aria-hidden="true"
					innerHTML={icon('check')}
				/>
			</span>
		</button>
	);
}

export function ThemeGallery(props: ThemeGalleryProps): JSX.Element {
	let element!: HTMLDivElement;
	const idPrefix = `theme-gallery-${++gallerySequence}`;
	const items = createMemo(() => props.items, {
		equals: (previous, next) => gallerySignature(previous) === gallerySignature(next),
	});
	const hasActive = createMemo(() => items().some((item) => item.name === props.activeName));

	function onKeyDown(event: KeyboardEvent) {
		const cards = Array.from(element.querySelectorAll<HTMLButtonElement>('button'));
		const current = cards.indexOf(document.activeElement as HTMLButtonElement);
		if (current === -1) return;
		let next = -1;
		if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
			next = (current + 1) % cards.length;
		} else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
			next = (current - 1 + cards.length) % cards.length;
		} else if (event.key === 'Home') {
			next = 0;
		} else if (event.key === 'End') {
			next = cards.length - 1;
		}
		if (next === -1) return;
		event.preventDefault();
		const target = cards[next];
		target.focus();
		props.onSelect(target.dataset.theme!);
	}

	return (
		<div
			ref={(node) => {
				element = node;
			}}
			class={[
				'nuggets-page-theme-gallery',
				{ 'nuggets-page-theme-gallery-compact': props.compact },
			]}
			role="radiogroup"
			aria-label="Theme"
			onKeyDown={onKeyDown}
		>
			<For each={groups}>
				{(group) => (
					<Show when={items().some((item) => item.custom === group.custom)}>
						<div class="nuggets-page-theme-gallery-group">
							<h3
								class="nuggets-page-theme-gallery-heading"
								id={`${idPrefix}-${group.id}`}
							>
								{group.label}
							</h3>
							<div class="nuggets-page-theme-gallery-grid">
								<For
									each={items().filter((item) => item.custom === group.custom)}
									keyed={(item) => item.name}
								>
									{(item) => (
										<ThemeCard
											item={item()}
											scheme={props.scheme}
											active={item().name === props.activeName}
											focusable={
												item().name === props.activeName ||
												(!hasActive() && item().name === items()[0]?.name)
											}
											onSelect={props.onSelect}
										/>
									)}
								</For>
							</div>
						</div>
					</Show>
				)}
			</For>
		</div>
	);
}
