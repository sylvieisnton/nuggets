import { For, Show, createSignal, flush } from 'solid-js';
import { downloadGameSaves, exportGameSaves, listSaveSites } from '../saves/export';
import { maxSavesFileBytes, type GameSavesFile, type SaveSiteSummary } from '../saves/types';
import { parseSavesFile } from '../saves/validate';
import { restoreGameSaves } from '../saves/restore';
import { openPrompt, type PromptDialogHandles } from './prompt';
import { describeRestoreSite } from './restore-summary';

export function openSavesDialog(
	parent: HTMLElement,
	options: { knownGameOrigins: () => Set<string>; notify: (message: string) => void },
): () => void {
	const [sites, setSites] = createSignal<SaveSiteSummary[]>([]);
	const [listMessage, setListMessage] = createSignal('Looking for saved site data...');
	const [status, setStatus] = createSignal('');
	const [restoring, setRestoring] = createSignal(false);
	const [selected, setSelected] = createSignal<Record<string, boolean>>({});
	let restoringNow = false;
	let selectAllInput: HTMLInputElement | undefined;
	let restoreInput: HTMLInputElement | undefined;
	let handles: PromptDialogHandles;

	const selectedOrigins = () =>
		sites()
			.map((site) => site.origin)
			.filter((origin) => selected()[origin] === true);
	const allChecked = () => {
		const list = sites();
		return list.length > 0 && list.every((site) => selected()[site.origin] === true);
	};
	const someChecked = () => {
		const list = sites();
		return list.some((site) => selected()[site.origin] === true);
	};
	const syncIndeterminate = () => {
		flush();
		if (!selectAllInput) return;
		selectAllInput.indeterminate = someChecked() && !allChecked();
	};
	const setAllSelected = (checked: boolean) => {
		const next: Record<string, boolean> = {};
		for (const site of sites()) next[site.origin] = checked;
		setSelected(next);
		syncIndeterminate();
	};

	const openRestoreConfirm = (file: GameSavesFile) => {
		openPrompt({
			parent,
			title: 'Restore game saves?',
			submit: 'Restore',
			children: () => (
				<>
					<p class="nuggets-page-games-saves-warning">
						Restoring replaces saved data stored in this browser for the sites in this
						file. Data for other sites is not changed.
					</p>
					<p class="nuggets-page-games-save-origins">
						{file.sites.map((site) => describeRestoreSite(site)).join('\n\n')}
					</p>
				</>
			),
			onSubmit: async (event, confirm) => {
				event.preventDefault();
				confirm.dialog.close();
				if (restoringNow) {
					setStatus('A restore is already in progress.');
					flush();
					return;
				}
				restoringNow = true;
				setRestoring(true);
				setStatus('Restoring game saves...');
				flush();
				try {
					const counts = await restoreGameSaves(file, {
						onBlocked: () => {
							setStatus('Close the game to finish restoring game saves...');
							flush();
						},
						onRollbackBlocked: () => {
							setStatus('Close the game to finish undoing the restore...');
							flush();
						},
					});
					options.notify('Game saves restored');
					setStatus(
						`Restored ${counts.sites} ${counts.sites === 1 ? 'site' : 'sites'} (${counts.localStorageKeys} local storage ${counts.localStorageKeys === 1 ? 'key' : 'keys'}, ${counts.databases} ${counts.databases === 1 ? 'database' : 'databases'}).`,
					);
				} catch (error) {
					setStatus(
						error instanceof Error ? error.message : 'Could not restore game saves.',
					);
				} finally {
					restoringNow = false;
					setRestoring(false);
					flush();
				}
			},
		});
	};

	handles = openPrompt({
		parent,
		title: 'Back up or restore game saves',
		submit: 'Back up',
		children: () => (
			<>
				<p class="nuggets-page-games-saves-warning" role="note">
					Save files can contain site logins, tokens, and personal data. Keep backup files
					private.
				</p>
				<p class="nuggets-page-hint">
					Saves are stored by site. Choose the sites to back up; restoring overwrites
					saved data for the sites in the file.
				</p>
				<label class="nuggets-page-games-save-select-all" hidden={sites().length === 0}>
					<input
						ref={(element) => {
							selectAllInput = element;
						}}
						type="checkbox"
						checked={allChecked()}
						onChange={(event) => setAllSelected(event.currentTarget.checked)}
					/>
					<span>Select all sites</span>
				</label>
				<div class="nuggets-page-games-save-list">
					<Show
						when={sites().length > 0}
						fallback={
							<p class="nuggets-page-games-collection-empty">{listMessage()}</p>
						}
					>
						<For each={sites()}>
							{(site) => (
								<label class="nuggets-page-games-save-row">
									<input
										type="checkbox"
										value={site.origin}
										checked={selected()[site.origin] === true}
										onChange={(event) => {
											setSelected({
												...selected(),
												[site.origin]: event.currentTarget.checked,
											});
											syncIndeterminate();
										}}
									/>
									<span class="nuggets-page-games-save-copy">
										<span class="nuggets-page-games-save-origin">
											{site.origin}
										</span>
										<span class="nuggets-page-games-save-detail">
											{[
												site.localStorageKeys > 0
													? `${site.localStorageKeys} local storage ${site.localStorageKeys === 1 ? 'key' : 'keys'}`
													: '',
												site.databases.length > 0
													? `${site.databases.length} ${site.databases.length === 1 ? 'database' : 'databases'}`
													: '',
											]
												.filter(Boolean)
												.join(' · ')}
										</span>
										<Show when={site.databases.length > 0}>
											<span class="nuggets-page-games-save-databases">
												{site.databases
													.map((database) => database.name)
													.join(', ')}
											</span>
										</Show>
									</span>
								</label>
							)}
						</For>
					</Show>
				</div>
				<p class="nuggets-page-games-saves-status" role="status" aria-live="polite">
					{status()}
				</p>
				<div class="nuggets-page-games-save-actions">
					<button
						type="button"
						class="nuggets-page-button"
						title="Restore game saves from a backup file"
						disabled={restoring()}
						onClick={() => restoreInput?.click()}
					>
						Restore
					</button>
					<input
						ref={(element) => {
							restoreInput = element;
						}}
						type="file"
						accept=".json,application/json"
						hidden
						disabled={restoring()}
						aria-label="Restore game saves from a backup file"
						onChange={async (event) => {
							const target = event.currentTarget;
							if (restoringNow) {
								target.value = '';
								return;
							}
							const file = target.files?.[0];
							target.value = '';
							if (!file) return;
							if (file.size > maxSavesFileBytes) {
								setStatus('That save file is too large.');
								flush();
								return;
							}
							let text: string;
							try {
								text = await file.text();
							} catch {
								setStatus('Could not read the save file.');
								flush();
								return;
							}
							let parsed: GameSavesFile;
							try {
								parsed = parseSavesFile(text);
							} catch (error) {
								setStatus(
									error instanceof Error
										? error.message
										: 'Could not read the save file.',
								);
								flush();
								return;
							}
							if (!parsed.sites.length) {
								setStatus('That save file does not contain any site data.');
								flush();
								return;
							}
							openRestoreConfirm(parsed);
						}}
					/>
				</div>
			</>
		),
		onSubmit: async (event) => {
			event.preventDefault();
			const origins = selectedOrigins();
			if (!origins.length) {
				setStatus('Select at least one site to back up.');
				flush();
				return;
			}
			const submit = handles.confirm;
			submit.disabled = true;
			setStatus('Preparing backup...');
			flush();
			try {
				const file = await exportGameSaves(origins);
				if (!file.sites.length) {
					setStatus('No saved data found for the selected sites.');
					flush();
					return;
				}
				downloadGameSaves(file);
				options.notify('Game saves backed up');
				setStatus(
					`Backed up ${file.sites.length} ${file.sites.length === 1 ? 'site' : 'sites'}.`,
				);
			} catch (error) {
				setStatus(error instanceof Error ? error.message : 'Could not back up game saves.');
			} finally {
				submit.disabled = false;
				flush();
			}
		},
	});

	void listSaveSites()
		.then((loaded) => {
			if (!handles.dialog.isConnected) return;
			const known = options.knownGameOrigins();
			const initial: Record<string, boolean> = {};
			for (const site of loaded) initial[site.origin] = known.has(site.origin);
			setSelected(initial);
			setSites(loaded);
			if (!loaded.length)
				setListMessage('No saved game site data found in this browser yet.');
			syncIndeterminate();
		})
		.catch((error: unknown) => {
			if (!handles.dialog.isConnected) return;
			setListMessage(
				error instanceof Error ? error.message : 'Could not read saved site data.',
			);
			flush();
		});
	return handles.dispose;
}
