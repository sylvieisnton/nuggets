import {
	registerDelegatedContainer,
	render,
	unregisterDelegatedContainer,
	type JSX,
} from '@solidjs/web';
import { Prompt, type PromptHandles } from '../../pages/ui';

type OpenPromptOptions = {
	parent: HTMLElement;
	title: string;
	submit: string;
	children: () => JSX.Element;
	onSubmit?: (event: SubmitEvent, handles: PromptHandles) => void | Promise<void>;
};

export type PromptDialogHandles = PromptHandles & { dispose: () => void };

const openDialogs = new WeakMap<HTMLElement, Set<() => void>>();

export function disposeGameDialogs(parent: HTMLElement): void {
	const dialogs = openDialogs.get(parent);
	if (!dialogs) return;
	for (const dispose of [...dialogs]) dispose();
	openDialogs.delete(parent);
}

function trackDialog(parent: HTMLElement, dispose: () => void): () => void {
	let dialogs = openDialogs.get(parent);
	if (!dialogs) {
		dialogs = new Set();
		openDialogs.set(parent, dialogs);
	}
	dialogs.add(dispose);
	const set = dialogs;
	return () => {
		set.delete(dispose);
		if (set.size === 0) openDialogs.delete(parent);
	};
}

export function openPrompt(options: OpenPromptOptions): PromptDialogHandles {
	const host = document.createElement('div');
	let handles: PromptHandles | undefined;
	let disposeRoot: (() => void) | undefined;
	let untrack: (() => void) | undefined;
	let disposed = false;
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		untrack?.();
		untrack = undefined;
		const current = handles;
		handles = undefined;
		if (current) unregisterDelegatedContainer(current.dialog);
		const root = disposeRoot;
		disposeRoot = undefined;
		root?.();
		current?.dialog.remove();
	};
	disposeRoot = render(
		() => (
			<Prompt
				title={options.title}
				submit={options.submit}
				onReady={(ready) => {
					handles = ready;
				}}
				onSubmit={(event) => options.onSubmit?.(event, handles!)}
				onClose={dispose}
			>
				{options.children()}
			</Prompt>
		),
		host,
	);
	const rendered = handles;
	if (!rendered) throw new Error('Prompt did not render');
	options.parent.append(rendered.dialog);
	registerDelegatedContainer(rendered.dialog);
	rendered.dialog.showModal();
	untrack = trackDialog(options.parent, dispose);
	return { ...rendered, dispose };
}
