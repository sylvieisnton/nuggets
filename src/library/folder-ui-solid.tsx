import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { matchFolder } from './folder-ui';

type FolderSelectProps = {
	folders: readonly string[];
	placeholder?: string;
	selected?: string;
	ref?: (select: HTMLSelectElement) => void;
};

export function FolderSelect(props: FolderSelectProps): JSX.Element {
	return (
		<select
			ref={(element) => props.ref?.(element)}
			value={matchFolder(props.folders, props.selected)}
		>
			{props.placeholder !== undefined ? <option value="">{props.placeholder}</option> : null}
			<For each={props.folders}>{(folder) => <option value={folder}>{folder}</option>}</For>
		</select>
	);
}

export function FolderDatalist(props: { id: string; folders: readonly string[] }): JSX.Element {
	return (
		<datalist id={props.id}>
			<For each={props.folders}>{(folder) => <option value={folder} />}</For>
		</datalist>
	);
}
