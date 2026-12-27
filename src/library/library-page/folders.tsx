import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { ALL_FOLDERS, UNCATEGORIZED, folderLeaf } from '../bookmarks';
import { showContextMenu } from '../../shared/context-menu';
import { bookmarkFilterSectionId } from '../../pages/sections';
import { isFolderFilter, type FolderFilterModel } from '../library-model';
import { Glyph } from '../../pages/ui';

type FolderChipProps = {
	label: string;
	value: string;
	selected: string;
	accessibleName?: string;
	toggle?: boolean;
	onSelect: (value: string, toggle: boolean) => void;
	onNewSubfolder: (parent: string) => void;
};

function FolderChip(props: FolderChipProps): JSX.Element {
	const id = () => bookmarkFilterSectionId(props.value);
	return (
		<button
			type="button"
			class="nuggets-page-folder-chip"
			data-filter={id()}
			aria-label={props.accessibleName}
			aria-pressed={bookmarkFilterSectionId(props.selected) === id() ? 'true' : 'false'}
			title={isFolderFilter(props.value) ? (props.accessibleName ?? props.value) : undefined}
			onClick={() => props.onSelect(props.value, props.toggle !== false)}
			onContextMenu={(event) => {
				if (!isFolderFilter(props.value)) return;
				const { value, onNewSubfolder } = props;
				showContextMenu(event.currentTarget, event, [
					{
						label: 'New subfolder...',
						icon: 'folder',
						action: () => onNewSubfolder(value),
					},
				]);
			}}
		>
			{props.label}
		</button>
	);
}

function FolderSeparator(): JSX.Element {
	return (
		<span class="nuggets-page-folder-separator" aria-hidden="true">
			{'\u203a'}
		</span>
	);
}

export function FolderFilter(props: {
	model: FolderFilterModel;
	onSelect: (value: string, toggle: boolean) => void;
	onNewFolder: (parent: string | undefined) => void;
}): JSX.Element {
	const parent = () => (isFolderFilter(props.model.selected) ? props.model.selected : undefined);
	const chip = (label: string, value: string, trail?: boolean) => (
		<FolderChip
			label={label}
			value={value}
			selected={props.model.selected}
			accessibleName={trail ? value : undefined}
			toggle={!trail && value !== ALL_FOLDERS}
			onSelect={props.onSelect}
			onNewSubfolder={props.onNewFolder}
		/>
	);
	const leafChip = (folder: string) => chip(folderLeaf(folder) ?? folder, folder, true);
	return (
		<>
			<div class="nuggets-page-folder-chips">
				{chip('All', ALL_FOLDERS)}
				<For each={props.model.topLevel}>{(folder) => chip(folder, folder)}</For>
				{props.model.showUncategorized ? chip('Uncategorized', UNCATEGORIZED) : null}
				<button
					type="button"
					class="nuggets-page-folder-chip nuggets-page-folder-new"
					data-action="new-folder"
					title={parent() ? `New folder in ${parent()}` : 'New folder'}
					onClick={() => props.onNewFolder(parent())}
				>
					<Glyph name="plus" />
					New folder
				</button>
			</div>
			{props.model.lineage.length > 1 || props.model.children.length ? (
				<div
					class="nuggets-page-folder-chips nuggets-page-folder-trail"
					role="group"
					aria-label={`Inside ${props.model.selected}`}
				>
					<For each={props.model.lineage}>
						{(folder, index) => (
							<>
								{index() ? <FolderSeparator /> : null}
								{leafChip(folder)}
							</>
						)}
					</For>
					{props.model.children.length ? <FolderSeparator /> : null}
					<For each={props.model.children}>{(folder) => leafChip(folder)}</For>
				</div>
			) : null}
		</>
	);
}
