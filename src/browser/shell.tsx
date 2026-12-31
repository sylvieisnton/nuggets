import { render, type JSX } from '@solidjs/web';
import { bundledAsset } from '../shared/bundled-asset';

function Header(): JSX.Element {
	return (
		<header>
			<div class="strip">
				<button
					id="tab-menu"
					data-icon="down"
					title="Tab actions"
					aria-label="Tab actions"
					aria-haspopup="menu"
					aria-expanded="false"
				></button>
				<div id="tab-panel">
					<button id="new-tab" data-icon="plus" title="New tab"></button>
					<div id="tabs"></div>
					<button id="tab-rail" data-icon="left" title="Collapse tab sidebar"></button>
				</div>
				<div class="spacer"></div>
			</div>
			<nav>
				<button id="back" data-icon="left" title="Back"></button>
				<button id="forward" data-icon="right" title="Forward"></button>
				<button id="reload" data-icon="reload" title="Reload"></button>
				<button id="home" data-icon="home" title="Home"></button>
				<form id="navigation">
					<span data-icon="search"></span>
					<input
						id="address"
						aria-label="Address"
						placeholder="Search or enter URL"
						autocomplete="off"
						spellcheck="false"
					/>
					<button id="star" type="button" data-icon="star" title="Bookmark page"></button>
				</form>
				<button id="bookmarks" data-icon="bookmark" title="Bookmarks"></button>
				<button id="history" data-icon="history" title="History"></button>
				<button
					id="reader-mode"
					type="button"
					data-icon="book-open"
					title="Reader mode"
					aria-label="Reader mode"
					aria-pressed="false"
					hidden
				></button>
				<button
					id="site-settings"
					type="button"
					data-icon="sliders"
					title="Site settings"
					aria-label="Site settings"
					aria-haspopup="dialog"
					aria-controls="site-settings-popup"
					aria-expanded="false"
				></button>
				<button
					id="adblock"
					type="button"
					data-icon="shield"
					title="Adblock"
					aria-haspopup="dialog"
					aria-controls="adblock-popup"
					aria-expanded="false"
				></button>
				<i></i>
				<button id="fullscreen" data-icon="expand" title="Toggle fullscreen"></button>
				<button id="settings" data-icon="settings" title="Settings"></button>
				<button id="browser-menu" data-icon="menu" title="Nuggets menu"></button>
			</nav>
			<div id="bookmark-bar"></div>
		</header>
	);
}

function StartPage(): JSX.Element {
	return (
		<section id="start">
			<div class="center">
				<h1>
					<img src={bundledAsset('/nuggets.png')} alt="" />
					Nuggets
				</h1>
				<form id="search">
					<button
						id="engine"
						type="button"
						title="Change search engine"
						aria-label="Change search engine"
					></button>
					<input
						id="query"
						placeholder="Search or enter URL"
						aria-label="Search the web or enter a URL"
						autocomplete="off"
						spellcheck="false"
					/>
					<button class="go" data-icon="right" title="Search"></button>
				</form>
				<div id="shortcuts"></div>
			</div>
			<footer>
				<time></time>
				<button id="customize" aria-controls="customize-sidebar" aria-expanded="false">
					<span data-icon="paintbrush" aria-hidden="true"></span>Customize
				</button>
			</footer>
		</section>
	);
}

function CustomizeSidebar(): JSX.Element {
	return (
		<aside
			id="customize-sidebar"
			class="customize-sidebar"
			aria-labelledby="customize-sidebar-title"
			hidden
		>
			<div class="customize-sidebar-header">
				<h2 id="customize-sidebar-title">Customize</h2>
				<button
					id="customize-sidebar-close"
					type="button"
					data-icon="x"
					title="Close customize"
					aria-label="Close customize"
				></button>
			</div>
			<div
				id="customize-sidebar-content"
				class="nuggets-page-results customize-sidebar-content"
			></div>
		</aside>
	);
}

function StartDialog(): JSX.Element {
	return (
		<dialog class="start-dialog" aria-labelledby="start-dialog-title">
			<div class="heading">
				<h2 id="start-dialog-title"></h2>
				<button data-icon="x" title="Close"></button>
			</div>
			<div id="content"></div>
		</dialog>
	);
}

function Shell(): JSX.Element {
	return (
		<>
			<Header />
			<div
				id="tab-resize"
				role="separator"
				aria-orientation="vertical"
				aria-label="Resize tab sidebar"
				aria-valuemin="150"
				aria-valuemax="480"
				aria-valuenow="214"
				tabindex="0"
				title="Drag to resize tab sidebar. Double-click to reset."
			></div>
			<main>
				<StartPage />
				<div id="frames"></div>
				<section id="internal" hidden></section>
				<div
					id="split-divider"
					role="separator"
					aria-orientation="vertical"
					aria-label="Resize split view"
					aria-valuemin="25"
					aria-valuemax="75"
					aria-valuenow="50"
					aria-valuetext="50%"
					tabindex="0"
					title="Drag to resize split view. Double-click to reset. Right-click to rotate."
					hidden
				></div>
				<CustomizeSidebar />
			</main>
			<StartDialog />
			<div id="toast" role="status" hidden></div>
		</>
	);
}

export function renderShell(
	host: HTMLElement = document.body,
	view: () => JSX.Element = () => <Shell />,
): () => void {
	host.classList.add('preload');
	return render(view, host);
}
