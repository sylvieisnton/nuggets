import { For, Show, createEffect, createMemo, onSettled, untrack } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import { closeContextMenuFor } from '../shared/context-menu';
import { Glyph } from '../pages/ui';
import {
	cardGap,
	collectionCategoryPrefix,
	gameCaptionParts,
	gameHue,
	gameInitials,
	rowHeight,
	type GameCard,
} from './card';
import { hiddenCategoryId } from './categories';
import { formatPlaytime } from './preferences';
import { createGamePreview } from './preview';
import { GamePreviewView } from './preview-view';
import type { CategoryEntry, GameJumpItem, GamesController } from './ui';

function CategoryButton(props: {
	controller: GamesController;
	entry: () => CategoryEntry;
}): JSX.Element {
	const controller = props.controller;
	const id = () => props.entry().id;
	const label = () => props.entry().label;
	const icon = () => props.entry().icon;
	const active = () => controller.activeCategory() === id();
	return (
		<button
			type="button"
			class={[
				'nuggets-page-games-category',
				{ 'games-category-dynamic': !!icon(), 'is-active': active() },
			]}
			aria-pressed={active() ? 'true' : 'false'}
			title={icon() ? (id().startsWith(collectionCategoryPrefix) ? label() : '') : undefined}
			onClick={() => controller.selectCategoryButton(id())}
			onContextMenu={(event) => controller.openCategoryMenu(id(), event.currentTarget, event)}
		>
			{icon() ? (
				<>
					<Glyph name={icon()!} />
					<span class="nuggets-page-games-category-label">{label()}</span>
				</>
			) : (
				label()
			)}
		</button>
	);
}

function GamePreview(props: { controller: GamesController; game: GameCard }): JSX.Element {
	let preview: HTMLDivElement | undefined;
	const controller = props.controller;
	const handle = createGamePreview(
		() => preview,
		() => controller.gridElement(),
		untrack(() => props.game),
		controller.isPrivate,
	);
	createEffect(
		() => props.game,
		(game) => handle.setGame(game),
	);
	onSettled(() => {
		if (!preview) return;
		handle.syncHue();
		controller.attachPreview(preview, handle);
		return () => {
			controller.detachPreview(preview!);
			handle.dispose();
		};
	});
	return (
		<div
			ref={(element) => {
				preview = element;
			}}
			class="nuggets-page-games-preview"
			aria-hidden="true"
		>
			<GamePreviewView state={handle.state} />
		</div>
	);
}

function GameCardView(props: {
	controller: GamesController;
	game: GameCard;
	index: number;
}): JSX.Element {
	const controller = props.controller;
	const game = () => props.game;
	const entry = () => controller.hiddenEntry(game().url);
	const seconds = () => controller.playtimeSeconds(game().url);
	const favorite = () => controller.isFavorite(game().url);
	const favoriteLabel = () => (favorite() ? 'Remove from favorites' : 'Add to favorites');
	const restoreHidden = () => {
		const hidden = entry();
		return !(hidden && controller.activeCategory() === hiddenCategoryId);
	};
	const captionParts = createMemo(() => gameCaptionParts(game()));
	const hostHidden = () => captionParts().length === 0 && seconds() <= 0 && entry() === undefined;
	const playtimeLabel = () => formatPlaytime(seconds());
	const position = () => {
		const index = controller.visibleStart() + props.index;
		const columns = controller.columns();
		return {
			top: `${Math.floor(index / columns) * rowHeight + cardGap / 2}px`,
			left: `calc(${index % columns} * (100% / ${columns}) + ${cardGap / 2}px)`,
			width: `calc(100% / ${columns} - ${cardGap}px)`,
			height: `${rowHeight - cardGap}px`,
		};
	};
	let control: HTMLButtonElement | undefined;

	createEffect(
		() => props.game,
		() => {
			if (control) closeContextMenuFor(control);
		},
	);
	onSettled(() => () => {
		if (control) closeContextMenuFor(control);
	});

	return (
		<div
			class={[
				'nuggets-page-games-card-wrap',
				{
					'is-hidden-game': entry() !== undefined,
					'is-broken-game': entry()?.reason === 'broken',
				},
			]}
			data-game-id={game().id}
			style={position()}
		>
			<button
				ref={(element) => {
					control = element;
				}}
				type="button"
				class="nuggets-page-games-card"
				data-game-id={game().id}
				onClick={() => controller.launch(game())}
				onContextMenu={(event) =>
					controller.openGameMenu(game(), event.currentTarget, event)
				}
			>
				<GamePreview controller={controller} game={game()} />
				<div class="nuggets-page-games-info">
					<div class="nuggets-page-games-title">{game().title}</div>
					<div class="nuggets-page-games-host" hidden={hostHidden()}>
						<For each={captionParts()}>
							{(part, index) => (
								<span
									class={
										index() === 0
											? 'nuggets-page-games-provider'
											: 'nuggets-page-games-site'
									}
								>
									{part}
								</span>
							)}
						</For>
						<Show when={seconds() > 0}>
							<span
								class="nuggets-page-games-playtime"
								title={`${playtimeLabel()} played`}
								aria-label={`Played ${playtimeLabel()}`}
							>
								{playtimeLabel()}
							</span>
						</Show>
						<Show when={entry()}>
							{(hidden) => (
								<span class="nuggets-page-games-status">
									{hidden().reason === 'broken' ? 'Broken' : 'Hidden'}
								</span>
							)}
						</Show>
					</div>
				</div>
			</button>
			<button
				type="button"
				class={['nuggets-page-games-favorite', { 'is-active': favorite() }]}
				data-game-id={game().id}
				aria-label={favoriteLabel()}
				title={favoriteLabel()}
				aria-pressed={favorite() ? 'true' : 'false'}
				onClick={(event) => {
					event.preventDefault();
					event.stopPropagation();
					controller.toggleFavorite(game());
				}}
			>
				<Glyph name="heart" />
			</button>
			<button
				type="button"
				class="nuggets-page-games-restore"
				data-game-id={game().id}
				aria-label="Restore game"
				title="Restore game"
				hidden={restoreHidden()}
				onClick={(event) => {
					event.preventDefault();
					event.stopPropagation();
					controller.restoreGame(game());
				}}
			>
				<Glyph name="restore" />
			</button>
		</div>
	);
}

function JumpItemView(props: {
	controller: GamesController;
	item: () => GameJumpItem;
}): JSX.Element {
	const game = () => props.item().game;
	const seconds = () => props.item().seconds;
	return (
		<button
			type="button"
			class="nuggets-page-games-jump-item"
			title={game().title}
			aria-label={`Play ${game().title}`}
			onClick={() => props.controller.launch(game())}
		>
			<div
				class="nuggets-page-games-jump-preview"
				style={{ '--game-hue': String(gameHue(game().id || game().title)) }}
				aria-hidden="true"
			>
				<Show
					when={game().image}
					fallback={
						<span class="nuggets-page-games-jump-initials">
							{gameInitials(game().title)}
						</span>
					}
				>
					<img
						class="nuggets-page-games-jump-image"
						alt=""
						loading="lazy"
						src={game().image}
					/>
				</Show>
			</div>
			<span class="nuggets-page-games-jump-copy">
				<span class="nuggets-page-games-jump-name">{game().title}</span>
				<Show when={seconds() > 0}>
					<span class="nuggets-page-games-jump-time">{formatPlaytime(seconds())}</span>
				</Show>
			</span>
		</button>
	);
}

function GamesPanel(props: { controller: GamesController }): JSX.Element {
	const controller = props.controller;
	return (
		<div class="nuggets-page-games" ref={controller.setPanel} hidden={controller.panelHidden()}>
			<div class="nuggets-page-games-header">
				<label class="nuggets-page-search nuggets-page-games-search">
					<Glyph name="search" />
					<input
						ref={controller.setSearchInput}
						type="search"
						placeholder="Search games"
						aria-label="Search games"
						autocomplete="off"
						spellcheck="false"
						onInput={(event) => controller.onSearchInput(event.currentTarget.value)}
					/>
				</label>
				<select
					ref={controller.setSortInput}
					class="nuggets-page-games-sort"
					aria-label="Sort games"
					onChange={(event) => controller.onSortChange(event.currentTarget.value)}
				>
					<option value="title">Title</option>
					<option value="provider">Provider</option>
					<option value="playtime">Most played</option>
				</select>
				<button
					type="button"
					class="nuggets-page-games-control"
					aria-label="Play a random game"
					title="Play a random game"
					disabled={controller.randomDisabled()}
					onClick={() => controller.randomPlay()}
				>
					<Glyph name="shuffle" />
				</button>
				<button
					type="button"
					class="nuggets-page-games-control"
					aria-label="Manage collections"
					title="Manage collections"
					onClick={() => controller.openCollectionsDialog()}
				>
					<Glyph name="folder" />
				</button>
				<button
					type="button"
					class="nuggets-page-games-control"
					aria-label="Clear playtime"
					title="Clear playtime"
					hidden={controller.clearPlaytimeHidden()}
					onClick={() => controller.openClearPlaytimeDialog()}
				>
					<Glyph name="eraser" />
				</button>
				<button
					type="button"
					class="nuggets-page-games-control"
					aria-label="Back up or restore game saves"
					title="Back up or restore game saves"
					onClick={() => controller.openSavesDialog()}
				>
					<Glyph name="file-down" />
				</button>
				<button
					type="button"
					class="nuggets-page-games-control"
					aria-label="Refresh game catalog"
					title="Refresh game catalog"
					disabled={controller.refreshDisabled()}
					onClick={() => controller.refreshCatalog()}
				>
					<Glyph name="refresh" />
				</button>
				<span
					class="nuggets-page-games-count"
					aria-live="polite"
					hidden={controller.countLabelHidden()}
				>
					{controller.countLabelText()}
				</span>
			</div>
			<section
				class="nuggets-page-games-jump"
				aria-label="Jump back in"
				hidden={controller.jumpHidden()}
			>
				<h2 class="nuggets-page-games-jump-title">Jump back in</h2>
				<div class="nuggets-page-games-jump-list">
					<For each={controller.jumpItems()} keyed={(item) => item.game.id}>
						{(item) => <JumpItemView controller={controller} item={item} />}
					</For>
				</div>
			</section>
			<div class="nuggets-page-games-filter-row">
				<div class="nuggets-page-games-categories" ref={controller.setCategories}>
					<For each={controller.categories()} keyed={(entry) => entry.id}>
						{(entry) => <CategoryButton controller={controller} entry={entry} />}
					</For>
				</div>
			</div>
			<div ref={controller.setGrid} class="nuggets-page-games-grid" tabindex="0">
				<div
					ref={controller.setSpacer}
					class="nuggets-page-games-spacer"
					style={{ height: `${controller.spacerHeight()}px` }}
				>
					<For each={controller.visibleGames()} keyed={(game) => game.id}>
						{(game, index) => (
							<GameCardView controller={controller} game={game()} index={index()} />
						)}
					</For>
				</div>
				<div class="nuggets-page-games-empty" hidden={controller.emptyHidden()}>
					Nothing here yet.
				</div>
			</div>
		</div>
	);
}

export function mountGamesView(container: HTMLElement, controller: GamesController): () => void {
	container.replaceChildren();
	const dispose = render(() => <GamesPanel controller={controller} />, container);
	controller.start();
	return dispose;
}
