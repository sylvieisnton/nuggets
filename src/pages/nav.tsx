import { For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { showContextMenu } from '../shared/context-menu';
import type { PageSection } from './sections';
import { Glyph } from './ui';
import type { NavigationActions } from './shell-model';
import { internalUrl, routes as pages, type Route as InternalPage } from './routes';

type NavSectionProps = {
	route: InternalPage;
	page: InternalPage | undefined;
	actions: NavigationActions;
	sections: readonly PageSection[];
	expanded: boolean;
	active: string | undefined;
	onToggle: () => void;
	onSelect: (id: string) => void;
};

export function NavSection(props: NavSectionProps): JSX.Element {
	const title = () => pages[props.route].title;
	const childrenId = () => `nuggets-page-nav-${props.route}`;
	const toggleLabel = () => `${props.expanded ? 'Hide' : 'Show'} ${title()} sections`;
	const open = () => props.actions.open(internalUrl(props.route));
	return (
		<div class="nuggets-page-nav-section" data-route={props.route}>
			<div class="nuggets-page-nav-row">
				<button
					type="button"
					class="nuggets-page-nav-item"
					title={title()}
					aria-label={title()}
					aria-current={props.page === props.route ? 'page' : undefined}
					onClick={open}
					onContextMenu={(event) =>
						showContextMenu(event.currentTarget, event, [
							{ label: 'Open', icon: 'external', action: open },
							{
								label: 'Open in new tab',
								icon: 'plus',
								action: () => props.actions.newTab(internalUrl(props.route)),
							},
						])
					}
				>
					<Glyph name={pages[props.route].icon} />
					<span class="nuggets-page-nav-label">{title()}</span>
				</button>
				<Show when={props.sections.length}>
					<button
						type="button"
						class="nuggets-page-nav-toggle"
						aria-controls={childrenId()}
						aria-expanded={props.expanded ? 'true' : 'false'}
						aria-label={toggleLabel()}
						title={toggleLabel()}
						onClick={() => props.onToggle()}
					>
						<Glyph name="down" />
					</button>
				</Show>
			</div>
			<Show when={props.sections.length}>
				<div class="nuggets-page-nav-children" id={childrenId()} hidden={!props.expanded}>
					<For each={props.sections}>
						{(section) => (
							<button
								type="button"
								class="nuggets-page-nav-subitem"
								data-section={section.id}
								data-route={props.route}
								data-depth={
									section.depth === undefined ? undefined : String(section.depth)
								}
								style={
									section.depth === undefined
										? undefined
										: {
												'--nav-folder-depth': String(
													Math.max(0, section.depth - 1),
												),
											}
								}
								aria-label={section.path || undefined}
								title={section.path || undefined}
								aria-current={
									props.page === props.route && props.active === section.id
										? 'true'
										: undefined
								}
								onClick={() => props.onSelect(section.id)}
							>
								<span class="nuggets-page-nav-label">{section.label}</span>
							</button>
						)}
					</For>
				</div>
			</Show>
		</div>
	);
}
