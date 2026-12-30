import { createSignal, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { icon } from '../shared/icons';
import { cachedImage, loadCatalogImage, loadGamePreviewImage } from './artwork';

export function GameThumbnail(props: { class: string; image: string; url: string }): JSX.Element {
	const { image, url } = props;
	const known = cachedImage(image) ?? cachedImage(url);
	const [source, setSource] = createSignal(known);
	if (!known) {
		void loadCatalogImage(image)
			.then((cover) => cover ?? loadGamePreviewImage(url))
			.then((loaded) => {
				if (loaded) setSource(loaded);
			});
	}
	return (
		<span class={props.class} aria-hidden="true">
			<Show when={source()} fallback={<span innerHTML={icon('gamepad')} />}>
				<img src={source()} alt="" />
			</Show>
		</span>
	);
}
