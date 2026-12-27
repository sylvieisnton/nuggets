import { For, Show, createMemo, createSignal, runWithOwner } from 'solid-js';
import {
	registerDelegatedContainer,
	render,
	unregisterDelegatedContainer,
	type JSX,
} from '@solidjs/web';
import {
	pendingPanicUrlChange,
	previewDataImport,
	type DataImportMode,
	type DataImportOptions,
	type DataImportPreview,
	type DataImportSection,
	type NuggetsData,
} from './data-transfer';
import { Prompt } from '../pages/ui';

type ConfirmImport = (options: DataImportOptions) => void | Promise<void>;

const modes: readonly { value: DataImportMode; label: string; description: string }[] = [
	{ value: 'merge', label: 'Merge', description: 'Add new items and keep your existing data.' },
	{
		value: 'replace',
		label: 'Replace',
		description: 'Replace included sections with the data in the file.',
	},
];

function sectionSummary(item: DataImportPreview): string {
	return `In file: ${item.incoming} · Currently: ${item.current}`;
}

function sectionAriaLabel(item: DataImportPreview): string {
	return (
		`${item.label} — in file: ${item.incoming}, currently: ${item.current}` +
		(item.dropped > 0 ? `, ${item.dropped} over the section limit` : '')
	);
}

function limitNoteText(item: DataImportPreview): string {
	return item.dropped > 0 ? `${item.dropped} won't fit: section limit reached.` : '';
}

function DataImportDialog(props: {
	data: NuggetsData;
	onConfirm: ConfirmImport;
	onClose: () => void;
}): JSX.Element {
	let dialog: HTMLDialogElement | undefined;
	let confirm: HTMLButtonElement | undefined;
	const sections = createMemo(() => previewDataImport(props.data));
	const [mode, setMode] = createSignal<DataImportMode>('merge');
	const [skipped, setSkipped] = createSignal<ReadonlySet<DataImportSection>>(new Set());
	const previews = createMemo(
		() =>
			new Map(
				previewDataImport(props.data, mode()).map((item) => [item.section, item] as const),
			),
	);
	const hasSelection = createMemo(() =>
		sections().some(({ section }) => !skipped().has(section)),
	);
	const panicChange = createMemo(() => {
		const settingsSkipped = skipped().has('settings');
		return settingsSkipped ? undefined : pendingPanicUrlChange(props.data, mode());
	});

	const excluded = new Set<DataImportSection>();

	function include(section: DataImportSection, included: boolean) {
		if (included) excluded.delete(section);
		else excluded.add(section);
		setSkipped(new Set(excluded));
		if (confirm) confirm.disabled = sections().every((item) => excluded.has(item.section));
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (sections().every(({ section }) => excluded.has(section))) return;
		const skipSections = sections()
			.map(({ section }) => section)
			.filter((section) => excluded.has(section));
		const options: DataImportOptions = { mode: mode(), skipSections };
		const { onConfirm } = props;
		dialog?.close();
		void Promise.resolve(onConfirm(options)).catch(() => {});
	}

	return (
		<Prompt
			title="Import this backup?"
			submit="Import data"
			onReady={(handles) => {
				dialog = handles.dialog;
				confirm = handles.confirm;
				handles.confirm.disabled = !previewDataImport(props.data).length;
			}}
			onSubmit={submit}
			onClose={() => props.onClose()}
		>
			<p class="nuggets-page-hint">
				{sections().length
					? 'Nothing changes until you choose Import data. Select the sections to include, then merge them with your current data or replace it.'
					: 'This file does not contain any data to import.'}
			</p>
			{sections().length ? (
				<>
					<div class="nuggets-page-import-group">
						<p class="nuggets-page-import-group-title">Sections to include</p>
						<div class="nuggets-page-choice-list">
							<For each={sections()}>
								{(initial) => {
									const item = () => previews().get(initial.section) ?? initial;
									return (
										<label class="nuggets-page-choice">
											<input
												type="checkbox"
												ref={(element) => (element.checked = true)}
												data-section={initial.section}
												aria-label={sectionAriaLabel(item())}
												onChange={(event) =>
													include(
														initial.section,
														event.currentTarget.checked,
													)
												}
											/>
											<span class="nuggets-page-choice-copy">
												<span class="nuggets-page-choice-title">
													{initial.label}
												</span>
												<span class="nuggets-page-field-description">
													{sectionSummary(item())}
												</span>
												<span
													class="nuggets-page-field-description import-limit-note"
													hidden={item().dropped === 0}
												>
													{limitNoteText(item())}
												</span>
											</span>
										</label>
									);
								}}
							</For>
						</div>
					</div>
					<div class="nuggets-page-import-group">
						<p class="nuggets-page-import-group-title">Import mode</p>
						<div
							class="nuggets-page-choice-list nuggets-page-import-mode"
							role="radiogroup"
							aria-label="Import mode"
						>
							<For each={modes}>
								{(choice) => (
									<label class="nuggets-page-choice">
										<input
											type="radio"
											name="data-import-mode"
											value={choice.value}
											checked={choice.value === 'merge'}
											aria-label={choice.label}
											onChange={(event) => {
												if (event.currentTarget.checked)
													setMode(choice.value);
											}}
										/>
										<span class="nuggets-page-choice-copy">
											<span class="nuggets-page-choice-title">
												{choice.label}
											</span>
											<span class="nuggets-page-field-description">
												{choice.description}
											</span>
										</span>
									</label>
								)}
							</For>
						</div>
					</div>
				</>
			) : null}
			<div
				class="nuggets-page-import-group nuggets-page-import-warning"
				role="note"
				aria-label="Panic key URL change"
				hidden={!panicChange()}
			>
				<p class="nuggets-page-import-group-title">Panic key URL will change</p>
				<div class="nuggets-page-import-warning-copy">
					<Show when={panicChange()}>
						{(change) => (
							<>
								<p class="nuggets-page-field-description">
									Importing this file changes the address the panic key opens.
									Pressing the panic key after importing will leave this page and
									redirect the tab to it.
								</p>
								<p class="nuggets-page-import-warning-value">
									{`Currently: ${change().current ?? 'no panic URL saved'}`}
								</p>
								<p class="nuggets-page-import-warning-value nuggets-page-import-warning-next">
									{`Incoming: ${change().next}`}
								</p>
							</>
						)}
					</Show>
				</div>
			</div>
			<p class="nuggets-page-hint" role="status" aria-live="polite">
				{sections().length && !hasSelection()
					? 'Select at least one section to import.'
					: ''}
			</p>
		</Prompt>
	);
}

const openPreviews = new WeakMap<HTMLElement, Set<() => void>>();

export function disposeDataImportPreviews(parent: HTMLElement): void {
	const previews = openPreviews.get(parent);
	if (!previews) return;
	for (const dispose of [...previews]) dispose();
	openPreviews.delete(parent);
}

export function openDataImportPreview(
	parent: HTMLElement,
	data: NuggetsData,
	onConfirm: ConfirmImport,
): () => void {
	const anchor = document.createElement('div');
	let dialog: HTMLDialogElement | undefined;
	let disposeRoot: (() => void) | undefined;
	let disposed = false;
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		const previews = openPreviews.get(parent);
		if (previews) {
			previews.delete(dispose);
			if (previews.size === 0) openPreviews.delete(parent);
		}
		const current = dialog;
		dialog = undefined;
		if (current) unregisterDelegatedContainer(current);
		const root = disposeRoot;
		disposeRoot = undefined;
		root?.();
		current?.remove();
	};
	runWithOwner(null, () => {
		disposeRoot = render(
			() => <DataImportDialog data={data} onConfirm={onConfirm} onClose={dispose} />,
			anchor,
		);
		dialog = anchor.querySelector('dialog') ?? undefined;
		if (!dialog) return;
		parent.append(dialog);
		registerDelegatedContainer(dialog);
		dialog.showModal();
	});
	if (!dialog) {
		dispose();
		return dispose;
	}
	let previews = openPreviews.get(parent);
	if (!previews) {
		previews = new Set();
		openPreviews.set(parent, previews);
	}
	previews.add(dispose);
	return dispose;
}
