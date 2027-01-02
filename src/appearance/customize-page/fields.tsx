import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { showContextMenu, type ContextMenuEntry } from '../../shared/context-menu';
import { FieldCopy, FieldRow, ToggleSwitch } from '../../pages/ui';
import {
	themeBackground,
	themeForScheme,
	type ThemeDefinition,
	type ThemeScheme,
} from '../theme-presets';

export function ThemeField(props: {
	label: string;
	rowClass?: string;
	hidden?: boolean;
	children: JSX.Element;
}): JSX.Element {
	return (
		<div
			class={['nuggets-page-field', props.rowClass ?? 'wallpaper-row']}
			hidden={props.hidden}
		>
			<FieldCopy label={props.label} />
			{props.children}
		</div>
	);
}

export function ToggleField(props: {
	label: string;
	description?: string;
	checked: boolean;
	onchange: (checked: boolean) => void;
}): JSX.Element {
	return (
		<FieldRow label={props.label} description={props.description}>
			<ToggleSwitch label={props.label} checked={props.checked} onchange={props.onchange} />
		</FieldRow>
	);
}

export function ThemeItem(props: {
	theme: ThemeDefinition;
	scheme: ThemeScheme;
	active: boolean;
	onUse: () => void;
	onEdit: () => void;
	onExport: () => void;
	onDelete: () => void;
}): JSX.Element {
	const look = () => themeForScheme(props.theme, props.scheme);

	function showMenu(event: MouseEvent & { currentTarget: HTMLDivElement }) {
		const entries: ContextMenuEntry[] = [];
		if (!props.active) {
			entries.push({ label: 'Use', icon: 'check', action: () => props.onUse() });
		}
		entries.push(
			{ label: 'Edit', icon: 'pencil', action: () => props.onEdit() },
			{ label: 'Export', icon: 'download', action: () => props.onExport() },
			{ label: 'Delete', icon: 'trash', action: () => props.onDelete() },
		);
		showContextMenu(event.currentTarget, event, entries);
	}

	function ActionButton(action: { action: string; label: string; run: () => void }): JSX.Element {
		return (
			<button
				type="button"
				class="nuggets-page-theme-action"
				data-action={action.action}
				data-theme={props.theme.name}
				aria-label={`${action.label} ${props.theme.name}`}
				onClick={() => action.run()}
			>
				{action.label}
			</button>
		);
	}

	return (
		<div class={['nuggets-page-theme-item', { active: props.active }]} onContextMenu={showMenu}>
			<span
				class="nuggets-page-theme-swatch"
				style={{
					background: themeBackground(look()),
					'--theme-accent': look().accent,
				}}
			/>
			<span class="nuggets-page-theme-copy">
				<span class="nuggets-page-theme-name">{props.theme.name}</span>
			</span>
			<div class="nuggets-page-theme-actions">
				<Show
					when={!props.active}
					fallback={<span class="nuggets-page-theme-badge">Active</span>}
				>
					<ActionButton action="use" label="Use" run={props.onUse} />
				</Show>
				<ActionButton action="edit" label="Edit" run={props.onEdit} />
				<ActionButton action="export" label="Export" run={props.onExport} />
				<ActionButton action="delete" label="Delete" run={props.onDelete} />
			</div>
		</div>
	);
}
