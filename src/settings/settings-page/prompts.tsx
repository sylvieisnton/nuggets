import { For, runWithOwner } from 'solid-js';
import {
	registerDelegatedContainer,
	render,
	unregisterDelegatedContainer,
	type JSX,
} from '@solidjs/web';
import { FieldRow, Prompt } from '../../pages/ui';

const dataChoices = [
	{ key: 'history', label: 'Browsing history', checked: true },
	{ key: 'downloads', label: 'Download list', checked: true },
	{ key: 'bookmarks', label: 'Bookmarks', checked: false },
	{
		key: 'siteData',
		label: 'Cookies and site data (signs you out and deletes game saves)',
		checked: false,
	},
] as const;

export function ClearDataPrompt(props: {
	onClear: (selected: ReadonlySet<string | undefined>) => void;
	onClose: () => void;
}): JSX.Element {
	return (
		<Prompt
			title="Clear browsing data?"
			submit="Clear selected"
			onReady={({ dialog, confirm }) => {
				confirm.classList.add('nuggets-page-danger');
				dialog.showModal();
			}}
			onClose={() => props.onClose()}
			onSubmit={(event) => {
				event.preventDefault();
				const form = event.currentTarget as HTMLFormElement;
				const selected = new Set(
					Array.from(form.querySelectorAll<HTMLInputElement>('input'))
						.filter((input) => input.checked)
						.map((input) => input.dataset.key),
				);
				form.closest('dialog')?.close();
				props.onClear(selected);
			}}
		>
			<div class="nuggets-page-choice-list">
				<For each={dataChoices}>
					{(choice) => (
						<label class="nuggets-page-choice">
							<input
								type="checkbox"
								checked={choice.checked}
								data-key={choice.key}
								aria-label={choice.label}
							/>
							<span class="nuggets-page-choice-copy">
								<span class="nuggets-page-choice-title">{choice.label}</span>
							</span>
						</label>
					)}
				</For>
			</div>
		</Prompt>
	);
}

export function ResetPrompt(props: { onReset: () => void; onClose: () => void }): JSX.Element {
	return (
		<Prompt
			title="Reset Nuggets settings?"
			submit="Reset settings"
			onReady={({ dialog }) => dialog.showModal()}
			onClose={() => props.onClose()}
			onSubmit={(event) => {
				event.preventDefault();
				(event.currentTarget as HTMLFormElement).closest('dialog')?.close();
				props.onReset();
			}}
		/>
	);
}

type WispChange = { current: string; next: string };

const openWispPrompts = new WeakMap<HTMLElement, Set<() => void>>();

export function disposeWispPrompts(parent: HTMLElement): void {
	const prompts = openWispPrompts.get(parent);
	if (!prompts) return;
	for (const dispose of [...prompts]) dispose();
	openWispPrompts.delete(parent);
}

function WispChangePrompt(props: {
	change: WispChange;
	onReady: (dialog: HTMLDialogElement) => void;
	onResolve: (accepted: boolean) => void;
}): JSX.Element {
	let accepted = false;
	return (
		<Prompt
			title="Change Wisp server?"
			submit="Use new Wisp server"
			onReady={({ dialog }) => props.onReady(dialog)}
			onSubmit={(event) => {
				event.preventDefault();
				accepted = true;
				(event.currentTarget as HTMLFormElement).closest('dialog')?.close();
			}}
			onClose={() => props.onResolve(accepted)}
		>
			<p class="nuggets-page-hint">
				This backup changes the Wisp server used for proxied pages.
			</p>
			<FieldRow tag="div" label="Current endpoint" value={props.change.current} />
			<FieldRow tag="div" label="New endpoint" value={props.change.next} />
		</Prompt>
	);
}

export function confirmWispServerChange(
	parent: HTMLElement,
	current: string,
	next: string,
): Promise<boolean> {
	return new Promise((resolve) => {
		const anchor = document.createElement('div');
		let dialog: HTMLDialogElement | undefined;
		let disposeRoot: (() => void) | undefined;
		let disposed = false;
		let settled = false;
		const settle = (accepted: boolean) => {
			if (settled) return;
			settled = true;
			resolve(accepted);
		};
		const dispose = () => {
			if (disposed) return;
			disposed = true;
			const prompts = openWispPrompts.get(parent);
			if (prompts) {
				prompts.delete(dispose);
				if (prompts.size === 0) openWispPrompts.delete(parent);
			}
			const currentDialog = dialog;
			dialog = undefined;
			if (currentDialog) unregisterDelegatedContainer(currentDialog);
			const root = disposeRoot;
			disposeRoot = undefined;
			root?.();
			currentDialog?.remove();
		};
		runWithOwner(null, () => {
			disposeRoot = render(
				() => (
					<WispChangePrompt
						change={{ current, next }}
						onReady={(ready) => {
							dialog = ready;
						}}
						onResolve={(accepted) => {
							settle(accepted);
							dispose();
						}}
					/>
				),
				anchor,
			);
			if (!dialog) return;
			parent.append(dialog);
			registerDelegatedContainer(dialog);
			dialog.showModal();
		});
		if (!dialog) {
			dispose();
			return;
		}
		let prompts = openWispPrompts.get(parent);
		if (!prompts) {
			prompts = new Set();
			openWispPrompts.set(parent, prompts);
		}
		prompts.add(dispose);
	});
}
