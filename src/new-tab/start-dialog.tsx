import { createSignal, flush, For, Show } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import {
	customEngineList,
	maxCustomEngines,
	maxEngineNameLength,
	validateCustomEngine,
	writeCustomEngines,
} from '../browser/address';
import { icon } from '../shared/icons';
import { formatShortcutKeys, shortcutGroups } from '../browser/keyboard';
import { internalRoute, internalUrl, routes } from '../pages/routes';
import { storage, writeEntries as save } from '../shared/storage';
import { showUndoToast } from '../shared/undo-toast';
import { notice } from '../shared/toast';
import { focusShortcut, readShortcuts, refreshShortcuts, restoreShortcut } from './start-shortcuts';

type StartDialogOptions = {
	refreshEngine: () => void;
};

export type StartDialogController = {
	openEngineManager: () => void;
	editShortcut: (index: number) => void;
	openShortcutHelp: () => void;
};

type DialogView = { kind: 'engines' } | { kind: 'shortcut'; index: number } | { kind: 'help' };

function EngineManager(props: { options: StartDialogOptions }): JSX.Element {
	let form!: HTMLFormElement;
	let nameInput!: HTMLInputElement;
	let templateInput!: HTMLInputElement;
	const [custom, setCustom] = createSignal(customEngineList());
	const [error, setError] = createSignal('');

	const showError = (message: string) => {
		setError(message);
		flush();
	};

	const remove = (index: number) => {
		const next = customEngineList();
		const [removed] = next.splice(index, 1);
		if (!writeCustomEngines(next)) {
			showError('Could not save the search engine.');
			return;
		}
		if (removed && storage.engine === removed.name) storage.engine = 'Bing';
		props.options.refreshEngine();
		showError('');
		setCustom(customEngineList());
	};

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		const name = nameInput.value.trim();
		const template = templateInput.value.trim();
		const existing = customEngineList();
		if (existing.length >= maxCustomEngines) {
			showError(`You can add up to ${maxCustomEngines} custom search engines.`);
			return;
		}
		const validation = validateCustomEngine(
			name,
			template,
			existing.map((engine) => engine.name),
		);
		if (validation) {
			showError(validation);
			(name ? templateInput : nameInput).focus();
			return;
		}
		if (!writeCustomEngines([...existing, { name, template }])) {
			showError('Could not save the search engine.');
			return;
		}
		showError('');
		form.reset();
		nameInput.focus();
		setCustom(customEngineList());
		props.options.refreshEngine();
		notice('Search engine added');
	};

	return (
		<>
			<form ref={form} class="engine-form" novalidate onSubmit={submit}>
				<label class="engine-field">
					<span>Name</span>
					<input
						ref={nameInput}
						name="name"
						maxlength={maxEngineNameLength}
						placeholder="Search engine name"
						aria-label="Search engine name"
						autocomplete="off"
						spellcheck="false"
					/>
				</label>
				<label class="engine-field">
					<span>URL template</span>
					<input
						ref={templateInput}
						name="template"
						placeholder="https://example.com/search?q=%s"
						aria-label="URL template"
						autocomplete="off"
						spellcheck="false"
					/>
				</label>
				<p class="engine-error" role="alert" hidden={!error()}>
					{error()}
				</p>
				<div class="dialog-actions">
					<button class="primary" type="submit">
						Save engine
					</button>
				</div>
			</form>
			<div class="engine-list" aria-label="Custom search engines">
				<Show
					when={custom().length > 0}
					fallback={<p class="engine-empty">No custom search engines yet.</p>}
				>
					<For each={custom()}>
						{(engine, index) => (
							<div class="engine-row">
								<span class="engine-copy">
									<span class="engine-name">{engine.name}</span>
									<span class="engine-template">{engine.template}</span>
								</span>
								<button
									type="button"
									class="engine-remove"
									aria-label={`Remove ${engine.name}`}
									innerHTML={icon('trash') + 'Remove'}
									onClick={() => remove(index())}
								/>
							</div>
						)}
					</For>
				</Show>
			</div>
		</>
	);
}

function ShortcutEditor(props: { index: number; close: () => void }): JSX.Element {
	const pages = readShortcuts();
	const previous = pages[props.index];
	let nameInput!: HTMLInputElement;
	let urlInput!: HTMLInputElement;

	const finish = () => {
		save('shortcuts', pages);
		refreshShortcuts();
		props.close();
		focusShortcut(props.index);
	};

	const remove = () => {
		const [removed] = pages.splice(props.index, 1);
		finish();
		if (removed) showUndoToast('Shortcut removed', () => restoreShortcut(props.index, removed));
	};

	const submit = (event: SubmitEvent) => {
		event.preventDefault();
		try {
			const input = urlInput.value.trim();
			const route = internalRoute(input);
			const title = nameInput.value.trim();
			if (route) {
				pages[props.index] = {
					title: title || routes[route].title,
					url: internalUrl(route),
				};
			} else {
				const target = new URL(input.includes('://') ? input : `https://${input}`);
				if (!['https:', 'http:'].includes(target.protocol))
					throw new Error('Unsupported protocol');
				pages[props.index] = { title: title || target.hostname, url: target.href };
			}
			finish();
		} catch {
			urlInput.setCustomValidity('Enter a website address');
			urlInput.reportValidity();
		}
	};

	return (
		<form onSubmit={submit}>
			<input
				ref={nameInput}
				maxlength="35"
				placeholder="Name"
				aria-label="Name"
				required={!internalRoute((previous?.url ?? '').trim())}
				value={previous?.title ?? ''}
			/>
			<input
				ref={urlInput}
				placeholder="Website URL"
				aria-label="Website URL"
				required
				value={previous?.url ?? ''}
				onInput={() => {
					urlInput.setCustomValidity('');
					nameInput.required = !internalRoute(urlInput.value.trim());
				}}
			/>
			<div class="dialog-actions">
				{previous ? (
					<button type="button" innerHTML={icon('trash') + 'Remove'} onClick={remove} />
				) : null}
				<button class="primary">Save</button>
			</div>
		</form>
	);
}

function ShortcutHelp(): JSX.Element {
	return (
		<div class="shortcut-help">
			<For each={shortcutGroups}>
				{(group) => (
					<section class="shortcut-group">
						<h3>{group.title}</h3>
						<For each={group.items}>
							{(item) => (
								<div class="shortcut-row">
									<span class="shortcut-label">{item.label}</span>
									<span class="shortcut-keys">
										<For each={formatShortcutKeys(item.keys)}>
											{(key) => <kbd>{key}</kbd>}
										</For>
									</span>
								</div>
							)}
						</For>
					</section>
				)}
			</For>
		</div>
	);
}

function DialogContent(props: {
	view?: DialogView;
	options: StartDialogOptions;
	close: () => void;
}): JSX.Element {
	return (
		<For each={props.view ? [props.view] : []}>
			{(view) => {
				if (view.kind === 'engines') return <EngineManager options={props.options} />;
				if (view.kind === 'shortcut') {
					return <ShortcutEditor index={view.index} close={props.close} />;
				}
				return <ShortcutHelp />;
			}}
		</For>
	);
}

export function mountStartDialog(
	dialog: HTMLDialogElement,
	options: StartDialogOptions,
): StartDialogController {
	const heading = dialog.querySelector('h2')!;
	const content = dialog.querySelector<HTMLElement>('#content')!;
	const [view, setView] = createSignal<DialogView>();

	render(
		() => <DialogContent view={view()} options={options} close={() => dialog.close()} />,
		content,
	);

	dialog.querySelector('button')!.addEventListener('click', () => dialog.close());
	dialog.addEventListener('click', (event) => {
		if (event.target === dialog) dialog.close();
	});

	const open = (next: DialogView, title: string) => {
		heading.textContent = title;
		setView(undefined);
		flush();
		dialog.showModal();
		setView(next);
		flush();
		content.querySelector('input')?.focus();
	};

	return {
		openEngineManager: () => open({ kind: 'engines' }, 'Search engines'),
		editShortcut: (index) => {
			const previous = readShortcuts()[index];
			open({ kind: 'shortcut', index }, previous ? 'Edit shortcut' : 'Add shortcut');
		},
		openShortcutHelp: () => open({ kind: 'help' }, 'Keyboard shortcuts'),
	};
}
