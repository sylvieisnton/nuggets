import { For, onSettled, type ParentProps } from 'solid-js';
import { dynamic, render, type JSX } from '@solidjs/web';
import { icon } from '../shared/icons';
import { sectionId, type FieldCopyOptions, type FieldRowOptions } from './ui';

type GlyphProps = {
	name: string;
};

export function Glyph(props: GlyphProps): JSX.Element {
	return <span class="nuggets-page-glyph" aria-hidden="true" innerHTML={icon(props.name)} />;
}

type ButtonProps = {
	part: string;
	label: string;
	action?: () => void;
	type?: 'button' | 'submit' | 'reset';
};

export function Button(props: ButtonProps): JSX.Element {
	return (
		<button
			type={props.type ?? 'button'}
			class={props.part ? `nuggets-page-${props.part}` : undefined}
			onClick={() => props.action?.()}
		>
			{props.label}
		</button>
	);
}

type IconButtonProps = {
	label: string;
	symbol: string;
	action: () => void;
};

export function IconButton(props: IconButtonProps): JSX.Element {
	return (
		<button
			type="button"
			class="nuggets-page-icon-button"
			title={props.label}
			aria-label={props.label}
			onClick={() => props.action()}
		>
			<Glyph name={props.symbol} />
		</button>
	);
}

type CardProps = {
	title: string;
};

export function Card(props: ParentProps<CardProps>): JSX.Element {
	return (
		<section class="nuggets-page-card" data-section={sectionId(props.title)}>
			<h2 class="nuggets-page-group-title">{props.title}</h2>
			{props.children}
		</section>
	);
}

export function orderedCards<Key extends string>(
	headings: Readonly<Record<Key, string>>,
	cards: Readonly<Record<Key, () => JSX.Element>>,
): JSX.Element {
	return (Object.keys(headings) as Key[]).map((key) => cards[key]());
}

type EmptyProps = {
	symbol: string;
	title: string;
};

export function Empty(props: EmptyProps): JSX.Element {
	return (
		<div class="nuggets-page-empty">
			<Glyph name={props.symbol} />
			<h2>{props.title}</h2>
		</div>
	);
}

type FieldCopyProps = FieldCopyOptions & {
	label: string;
};

export function FieldCopy(props: FieldCopyProps): JSX.Element {
	return (
		<span class="nuggets-page-field-copy">
			<span class="nuggets-page-field-title">{props.label}</span>
			{props.description ? (
				<span class="nuggets-page-field-description">{props.description}</span>
			) : null}
			{props.value !== undefined ? (
				<span class="nuggets-page-value">{props.value}</span>
			) : null}
		</span>
	);
}

type FieldRowProps = FieldRowOptions & {
	label: string;
};

export function FieldRow(props: ParentProps<FieldRowProps>): JSX.Element {
	const Tag = dynamic(() => (props.tag === 'div' ? 'div' : 'label'));
	return (
		<Tag class="nuggets-page-field">
			<FieldCopy label={props.label} description={props.description} value={props.value} />
			{props.children}
		</Tag>
	);
}

type ToggleSwitchProps = {
	label: string;
	checked: boolean;
	onchange: (checked: boolean) => void;
};

export function ToggleSwitch(props: ToggleSwitchProps): JSX.Element {
	return (
		<input
			class="nuggets-page-toggle"
			type="checkbox"
			role="switch"
			aria-label={props.label}
			checked={props.checked}
			onChange={(event) => props.onchange(event.currentTarget.checked)}
		/>
	);
}

type SelectControlProps = {
	label: string;
	choices: readonly string[];
	value: string;
	onchange: (value: string) => void;
};

export function SelectControl(props: SelectControlProps): JSX.Element {
	const selected = () =>
		props.choices.includes(props.value) ? props.value : (props.choices[0] ?? '');
	return (
		<select
			aria-label={props.label}
			value={selected()}
			onChange={(event) => props.onchange(event.currentTarget.value)}
		>
			<For each={props.choices}>{(choice) => <option>{choice}</option>}</For>
		</select>
	);
}

export type PromptHandles = {
	dialog: HTMLDialogElement;
	form: HTMLFormElement;
	body: HTMLDivElement;
	cancel: HTMLButtonElement;
	confirm: HTMLButtonElement;
};

type PromptProps = {
	title: string;
	submit: string;
	children?: JSX.Element;
	onSubmit?: (event: SubmitEvent) => void;
	onCancel?: () => void;
	onClose?: () => void;
	onReady?: (handles: PromptHandles) => void;
};

export function Prompt(props: PromptProps): JSX.Element {
	let dialog!: HTMLDialogElement;
	let form!: HTMLFormElement;
	let body!: HTMLDivElement;
	let cancel!: HTMLButtonElement;
	let confirm!: HTMLButtonElement;
	onSettled(() => {
		props.onReady?.({ dialog, form, body, cancel, confirm });
	});
	return (
		<dialog
			ref={(element) => {
				dialog = element;
			}}
			class="nuggets-page-dialog"
			aria-label={props.title}
			onClick={(event) => {
				if (event.target === event.currentTarget) dialog.close();
			}}
			onClose={() => {
				props.onClose?.();
				dialog.remove();
			}}
		>
			<form
				ref={(element) => {
					form = element;
				}}
				class="nuggets-page-form"
				onSubmit={(event) => props.onSubmit?.(event)}
			>
				<h2>{props.title}</h2>
				<div
					ref={(element) => {
						body = element;
					}}
					class="nuggets-page-prompt-body"
				>
					{props.children}
				</div>
				<div class="nuggets-page-prompt-actions">
					<button
						ref={(element) => {
							cancel = element;
							element.autofocus = true;
						}}
						type="button"
						class="nuggets-page-button"
						onClick={() => {
							props.onCancel?.();
							dialog.close();
						}}
					>
						Cancel
					</button>
					<button
						ref={(element) => {
							confirm = element;
						}}
						type="submit"
						class="nuggets-page-primary"
					>
						{props.submit}
					</button>
				</div>
			</form>
		</dialog>
	);
}

export function mountComponent(host: HTMLElement, view: () => JSX.Element): () => void {
	return render(view, host);
}
