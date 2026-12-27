import { For, createSignal, flush, onSettled } from 'solid-js';
import { Portal, render, type JSX } from '@solidjs/web';
import { icon } from '../shared/icons';
import {
	defaultGroupColor,
	groupColors,
	maxGroupNameLength,
	normalizeGroupColor,
	type GroupColorId,
} from './groups';

type GroupDialogResult = { name: string; color: GroupColorId };

export type GroupDialogOptions = {
	title: string;
	submitLabel: string;
	name?: string;
	color?: string;
	onSave: (result: GroupDialogResult) => void;
};

type OpenGroupDialog = { dialog: HTMLDialogElement; dispose: () => void };

let openDialog: OpenGroupDialog | undefined;

function closeOpenDialog(): void {
	const current = openDialog;
	if (!current) return;
	openDialog = undefined;
	if (current.dialog.open) current.dialog.close();
	current.dispose();
}

type GroupDialogProps = {
	options: GroupDialogOptions;
	onReady: (dialog: HTMLDialogElement) => void;
	onClosed: (dialog: HTMLDialogElement) => void;
};

function GroupDialog(props: GroupDialogProps): JSX.Element {
	const [error, setError] = createSignal<string>();
	let dialog!: HTMLDialogElement;
	let nameInput!: HTMLInputElement;
	let colors!: HTMLDivElement;

	const initialColor = () => normalizeGroupColor(props.options.color ?? defaultGroupColor);
	const close = () => dialog.close();
	const setErrorText = (message: string | undefined) => {
		setError(message);
		flush();
	};

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		const name = nameInput.value.trim().replace(/\s+/g, ' ');
		if (!name) {
			setErrorText('Enter a group name.');
			nameInput.focus();
			return;
		}
		const colorInput = colors.querySelector<HTMLInputElement>(
			'input[name="group-color"]:checked',
		);
		const color = normalizeGroupColor(colorInput?.value);
		const result = { name: name.slice(0, maxGroupNameLength), color };
		dialog.close();
		props.options.onSave(result);
	};

	onSettled(() => {
		props.onReady(dialog);
		dialog.showModal();
		nameInput.focus();
		nameInput.select();
	});

	return (
		<Portal mount={document.body}>
			<dialog
				class="tab-group-dialog"
				aria-label={props.options.title}
				ref={(element) => {
					dialog = element;
				}}
				onClick={(event) => {
					if (event.target === event.currentTarget) close();
				}}
				onCancel={(event) => {
					event.preventDefault();
					close();
				}}
				onClose={() => props.onClosed(dialog)}
			>
				<form novalidate onSubmit={submit}>
					<div class="heading">
						<h2>{props.options.title}</h2>
						<button
							type="button"
							class="tab-group-close"
							title="Close"
							aria-label="Close"
							innerHTML={icon('x')}
							onClick={close}
						/>
					</div>
					<label class="tab-group-field">
						<span>Group name</span>
						<input
							type="text"
							class="tab-group-name"
							maxlength={maxGroupNameLength}
							placeholder="Group"
							autocomplete="off"
							spellcheck="false"
							defaultValue={props.options.name ?? ''}
							aria-label="Group name"
							ref={(element) => {
								nameInput = element;
							}}
							onInput={() => setErrorText(undefined)}
						/>
					</label>
					<fieldset class="tab-group-fieldset">
						<legend>Color</legend>
						<div
							class="tab-group-colors"
							role="radiogroup"
							aria-label="Group color"
							ref={(element) => {
								colors = element;
							}}
						>
							<For each={groupColors}>
								{(entry) => (
									<label
										class="tab-group-color"
										style={{ '--group-swatch': entry.value }}
									>
										<input
											type="radio"
											name="group-color"
											value={entry.id}
											checked={entry.id === initialColor()}
											aria-label={entry.label}
										/>
										<span class="tab-group-swatch" aria-hidden="true" />
										<span class="tab-group-color-name">{entry.label}</span>
									</label>
								)}
							</For>
						</div>
					</fieldset>
					<p class="tab-group-error" role="alert" hidden={!error()}>
						{error()}
					</p>
					<div class="dialog-actions">
						<button type="button" onClick={close}>
							Cancel
						</button>
						<button type="submit" class="primary">
							{props.options.submitLabel}
						</button>
					</div>
				</form>
			</dialog>
		</Portal>
	);
}

export function openGroupDialog(options: GroupDialogOptions): void {
	if (typeof document === 'undefined') return;
	closeOpenDialog();
	const host = document.createElement('div');
	let dialog: HTMLDialogElement | undefined;
	let dispose = () => {};
	dispose = render(
		() => (
			<GroupDialog
				options={options}
				onReady={(element) => {
					dialog = element;
				}}
				onClosed={(closed) => {
					if (!openDialog || openDialog.dialog !== closed) return;
					openDialog = undefined;
					dispose();
				}}
			/>
		),
		host,
	);
	if (dialog) openDialog = { dialog, dispose };
}
