import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Prompt } from '../../pages/ui';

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
