import { ChevronsRight, Folder, createElement } from 'lucide';
import { For, Show, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EntryButton, createSymbolNode } from './parts';
import { PanelContent } from './panel';
import type { BookmarkBarController } from './types';

export function BookmarkBar(props: { controller: BookmarkBarController }): JSX.Element {
	const controller = () => props.controller;
	const panelState = () => controller().panel();
	const activePanel = () => (panelState().content.kind === 'none' ? undefined : panelState());
	const panelRole = () => {
		const state = panelState();
		if (state.content.kind === 'none') return undefined;
		if (state.mode === 'menu') return 'menu';
		if (state.mode === 'list') return 'group';
		return 'dialog';
	};
	onSettled(() => controller().setup());
	return (
		<>
			<div
				class="bb-strip"
				ref={(element) => {
					controller().refs.strip = element;
				}}
			>
				<div
					class="bb-rail"
					ref={(element) => {
						controller().refs.rail = element;
					}}
				>
					<For each={controller().entries()}>
						{(bookmark, index) => (
							<EntryButton
								bookmark={bookmark}
								index={index()}
								hidden={index() >= controller().visibleCount()}
								controller={controller()}
							/>
						)}
					</For>
				</div>
				<button
					ref={(element) => {
						controller().refs.overflow = element;
					}}
					type="button"
					class="bb-overflow"
					title="More bookmarks"
					aria-label="More bookmarks"
					aria-expanded="false"
					aria-controls={controller().panelId}
					hidden={controller().overflowHidden()}
					onClick={(event) => controller().toggleOverflow(event)}
				>
					{createSymbolNode(createElement(ChevronsRight).outerHTML)}
				</button>
			</div>
			<button
				ref={(element) => {
					controller().refs.all = element;
				}}
				type="button"
				class="bb-all"
				onClick={() => controller().actions.open('nuggets://bookmarks')}
				onAuxClick={(event) => {
					if (event.button !== 1) return;
					event.preventDefault();
					controller().actions.newTab('nuggets://bookmarks');
				}}
			>
				{createSymbolNode(createElement(Folder).outerHTML)}
				<span class="bb-label">All bookmarks</span>
			</button>
			<div
				ref={(element) => {
					controller().refs.panel = element;
					element.popover = 'auto';
				}}
				class="bb-panel"
				id={controller().panelId}
				role={panelRole()}
				aria-label={activePanel()?.label}
				onKeyDown={(event) => controller().onPanelKeyDown(event)}
				onToggle={() => {
					if (!controller().isOpen()) {
						controller().refs.overflow!.setAttribute('aria-expanded', 'false');
					}
				}}
			>
				<Show when={activePanel()} keyed>
					{(state) => <PanelContent state={state} controller={controller()} />}
				</Show>
			</div>
		</>
	);
}
