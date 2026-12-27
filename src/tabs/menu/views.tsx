import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { icon } from '../../shared/icons';
import type { SectionKey } from './sections';

export type TabMenuActionProps = {
	label: string;
	iconName: string;
	onSelect: () => void;
};

export function TabMenuAction(props: TabMenuActionProps): JSX.Element {
	return (
		<button
			type="button"
			class="tab-menu-action"
			ref={(element) => {
				element.insertAdjacentHTML('afterbegin', icon(props.iconName));
			}}
			onClick={() => props.onSelect()}
		>
			<span>{props.label}</span>
		</button>
	);
}

export type TabMenuRowProps = {
	entryIcon: HTMLElement;
	title: string;
	active: boolean;
	meta?: string;
	onSelect: () => void;
};

export function TabMenuRow(props: TabMenuRowProps): JSX.Element {
	return (
		<button
			type="button"
			role="menuitem"
			class={['tab-menu-tab', { active: props.active }]}
			aria-current={props.active ? 'true' : undefined}
			onClick={() => props.onSelect()}
		>
			<span
				class="tab-menu-tab-icon"
				aria-hidden="true"
				ref={(element) => {
					element.append(props.entryIcon.cloneNode(true));
				}}
			/>
			<span class="tab-menu-tab-copy">
				<span class="tab-menu-tab-title">{props.title || 'New Tab'}</span>
				<Show when={props.meta}>
					{(meta) => <span class="tab-menu-tab-meta">{meta()}</span>}
				</Show>
			</span>
		</button>
	);
}

export type TabMenuSectionProps = {
	sectionKey: SectionKey;
	title: string;
	expanded: boolean;
	onToggle: () => void;
	children: JSX.Element;
};

export function TabMenuSection(props: TabMenuSectionProps): JSX.Element {
	return (
		<div
			class="tab-menu-section"
			data-section={props.sectionKey}
			data-expanded={String(props.expanded)}
		>
			<button
				type="button"
				class="tab-menu-section-heading"
				aria-expanded={props.expanded ? 'true' : 'false'}
				onClick={() => props.onToggle()}
			>
				<span>{props.title}</span>
				<span class="tab-menu-chevron" aria-hidden="true" innerHTML={icon('down')} />
			</button>
			<div class="tab-menu-list">{props.children}</div>
		</div>
	);
}
