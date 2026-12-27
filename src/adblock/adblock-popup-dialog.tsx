import { render } from '@solidjs/web';

export type FilterDialogOptions = {
	title: string;
	description: string;
	value: string;
	multiline?: boolean;
	submitLabel: string;
	onSave: (value: string) => void;
};

function FilterForm(props: FilterDialogOptions & { dialog: HTMLDialogElement; ready: FieldReady }) {
	let form!: HTMLFormElement;
	let field!: HTMLInputElement | HTMLTextAreaElement;
	const bindField = (element: HTMLInputElement | HTMLTextAreaElement) => {
		field = element;
		element.value = props.value;
		element.spellcheck = false;
		props.ready(element);
	};
	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		const value = field.value.trim();
		if (!value) {
			field.focus();
			return;
		}
		const save = props.onSave;
		props.dialog.close();
		save(value);
	};
	return (
		<form
			ref={(element) => {
				form = element;
			}}
			onSubmit={submit}
		>
			<h2>{props.title}</h2>
			<p>{props.description}</p>
			{props.multiline ? (
				<textarea
					ref={bindField}
					aria-label={props.title}
					onKeyDown={(event) => {
						if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
						event.preventDefault();
						form.requestSubmit();
					}}
				/>
			) : (
				<input ref={bindField} type="text" aria-label={props.title} />
			)}
			<div class="dialog-actions">
				<button type="button" onClick={() => props.dialog.close()}>
					Cancel
				</button>
				<button type="submit" class="primary">
					{props.submitLabel}
				</button>
			</div>
		</form>
	);
}

type FieldReady = (field: HTMLInputElement | HTMLTextAreaElement) => void;

export function openFilterDialog(options: FilterDialogOptions): void {
	if (!document.body) return;
	const dialog = document.createElement('dialog');
	dialog.className = 'adblock-dialog';
	dialog.setAttribute('aria-label', options.title);
	let field: HTMLInputElement | HTMLTextAreaElement | undefined;
	const dispose = render(
		() => (
			<FilterForm
				{...options}
				dialog={dialog}
				ready={(element) => {
					field = element;
				}}
			/>
		),
		dialog,
	);
	dialog.addEventListener('close', () => {
		dispose();
		dialog.remove();
	});
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog) dialog.close();
	});
	document.body.append(dialog);
	dialog.showModal();
	field?.focus();
}
