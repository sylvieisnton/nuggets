import './data-pages.scss';
import { createSignal, For, Show } from 'solid-js';
import { render } from '@solidjs/web';
import { reloadAdblock, updateAdblockLists } from '../adblock';
import { writeBookmarkFolders } from '../library/bookmarks';
import { disposeDataImportPreviews, openDataImportPreview } from './data-import-preview';
import {
	applyDataImport,
	downloadData,
	exportData,
	parseDataImport,
	type DataImportOptions,
	type NuggetsData,
} from './data-transfer';
import { clearDownloads } from '../library/downloads';
import { invalidateHistoryUndo } from '../library/history-undo';
import { clearSiteData } from './site-data';
import { cloakMatchesQuery, renderCloakSettings } from './cloak';
import {
	Card,
	Empty,
	FieldRow,
	Glyph,
	SelectControl,
	ToggleSwitch,
	orderedCards,
} from '../pages/ui';
import { preferenceEnabled, setPreference } from '../shared/preferences';
import { applyWispServer } from '../proxy/index.ts';
import { defaultWispServer } from '../proxy/wisp';
import { storage, writeEntries } from '../shared/storage';
import {
	dataTools,
	focusAction,
	pendingWispServerChange,
	resetStoredSettings,
	settings,
	type Actions,
	type DataToolLabel,
	type Setting,
} from './settings-page/data';
import { ProxyCard, proxyMatchesQuery } from './settings-page/proxy';
import {
	ClearDataPrompt,
	ResetPrompt,
	confirmWispServerChange,
	disposeWispPrompts,
} from './settings-page/prompts';
import { routes } from '../pages/routes';

export { pendingWispServerChange, wispEndpoint } from './settings-page/data';
export { proxyKeywords, proxyMatchesQuery } from './settings-page/proxy';
import { notify } from '../shared/utils';

type SettingsViewProps = {
	host: HTMLElement;
	actions: Actions;
	refresh: () => void;
	groups: { title: string; fields: Setting[] }[];
	proxy: boolean;
	cloak: HTMLElement | undefined;
	tools: readonly (typeof dataTools)[number][];
};

function SettingsView(props: SettingsViewProps) {
	let importInput: HTMLInputElement | undefined;
	const [dataStatus, setDataStatus] = createSignal('');
	const [prompt, setPrompt] = createSignal<'clear' | 'reset'>();

	function clearData(selected: ReadonlySet<string | undefined>) {
		const { host, actions, refresh } = props;
		if (selected.has('history')) {
			invalidateHistoryUndo();
			writeEntries('history', []);
		}
		if (selected.has('downloads')) clearDownloads();
		if (selected.has('siteData')) {
			void clearSiteData().then((cleared) => {
				window.dispatchEvent(new Event('sitedatacleared'));
				notify(
					cleared ? 'Cookies and site data cleared' : 'Could not clear all site data.',
				);
			});
		}
		if (selected.has('bookmarks')) {
			writeEntries('bookmarks', []);
			writeBookmarkFolders([]);
		}
		actions.changed();
		refresh();
		focusAction(host, 'Clear browsing data');
	}

	function resetSettings() {
		const { host, actions, refresh } = props;
		resetStoredSettings();
		reloadAdblock();
		void updateAdblockLists();
		actions.changed();
		refresh();
		focusAction(host, 'Reset settings');
		void applyWispServer(defaultWispServer()).catch(() => {});
	}

	async function importFile(input: HTMLInputElement) {
		const { host, actions, refresh } = props;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		let text: string;
		try {
			text = await file.text();
		} catch {
			setDataStatus('Could not read the data file.');
			return;
		}
		let data: NuggetsData;
		try {
			data = parseDataImport(text);
		} catch (error) {
			setDataStatus(error instanceof Error ? error.message : 'Could not read the data file.');
			return;
		}
		openDataImportPreview(host, data, async (selection) => {
			const options: DataImportOptions = { ...selection };
			const change = options.skipSections?.includes('settings')
				? undefined
				: pendingWispServerChange(data, options.mode);
			if (change) {
				const useIncoming = await confirmWispServerChange(
					host,
					change.current,
					change.next,
				);
				if (!useIncoming) {
					options.skipSettings = [...(options.skipSettings ?? []), 'wispServer'];
				}
			}
			try {
				applyDataImport(data, options);
				reloadAdblock();
				void updateAdblockLists();
				if (change && !options.skipSettings?.includes('wispServer')) {
					void applyWispServer().catch(() => {});
				}
				setDataStatus('');
				notify('Data imported');
				actions.changed();
				refresh();
			} catch (error) {
				setDataStatus(error instanceof Error ? error.message : 'Could not import data.');
			}
		});
	}

	const run: Record<DataToolLabel, () => void> = {
		'Export data': () => {
			downloadData(exportData());
			notify('Data exported');
		},
		'Import data': () => importInput?.click(),
		'Clear browsing data': () => setPrompt('clear'),
		'Reset settings': () => setPrompt('reset'),
	};

	return (
		<>
			{orderedCards(routes.settings.cards, {
				browser: () => (
					<For each={props.groups}>
						{(group) => (
							<Card title={group.title}>
								<For each={group.fields}>
									{(setting) => (
										<FieldRow label={setting.label}>
											{setting.toggle ? (
												<ToggleSwitch
													label={setting.label}
													checked={preferenceEnabled(setting.toggle)}
													onchange={(checked) => {
														setPreference(setting.toggle!, checked);
														props.actions.changed();
													}}
												/>
											) : (
												<SelectControl
													label={setting.label}
													choices={setting.choices}
													value={
														storage[setting.key] ??
														setting.fallback ??
														''
													}
													onchange={(value) => {
														storage[setting.key] = value;
														props.actions.changed();
													}}
												/>
											)}
										</FieldRow>
									)}
								</For>
							</Card>
						)}
					</For>
				),
				proxy: () => (props.proxy ? <ProxyCard /> : null),
				privacy: () => props.cloak,
				data: () => (
					<Show when={props.tools.length}>
						<Card title={routes.settings.cards.data}>
							<For each={props.tools}>
								{(tool) => (
									<FieldRow tag="div" label={tool.label}>
										<button
											type="button"
											class="nuggets-page-button"
											onClick={() => run[tool.label]()}
										>
											<Glyph name={tool.symbol} />
											{tool.label}
										</button>
									</FieldRow>
								)}
							</For>
							<p class="nuggets-page-hint" role="status" aria-live="polite">
								{dataStatus()}
							</p>
							<input
								ref={(element) => {
									importInput = element;
								}}
								type="file"
								accept=".json,application/json"
								hidden
								aria-label="Import data file"
								onChange={(event) => void importFile(event.currentTarget)}
							/>
						</Card>
					</Show>
				),
			})}
			{!props.groups.length && !props.proxy && !props.cloak && !props.tools.length ? (
				<Empty symbol="search" title="No matching settings" />
			) : null}
			<Show when={prompt() === 'clear'}>
				<ClearDataPrompt onClear={clearData} onClose={() => setPrompt(undefined)} />
			</Show>
			<Show when={prompt() === 'reset'}>
				<ResetPrompt onReset={resetSettings} onClose={() => setPrompt(undefined)} />
			</Show>
		</>
	);
}

export function renderSettings(
	results: HTMLElement,
	query: string,
	actions: Actions,
	refresh: () => void,
): () => void {
	const cleanups: (() => void)[] = [];
	const groups = settings
		.map(({ title, fields }) => ({
			title,
			fields: fields.filter(({ label, choices }) =>
				`${title} ${label} ${choices.join(' ')}`.toLowerCase().includes(query),
			),
		}))
		.filter((group) => group.fields.length);
	const cloak = cloakMatchesQuery(query)
		? renderCloakSettings(actions.changed, (cleanup) => cleanups.push(cleanup))
		: undefined;
	const tools = dataTools.filter((tool) =>
		`${routes.settings.cards.data} ${tool.label} ${'keywords' in tool ? tool.keywords : ''}`
			.toLowerCase()
			.includes(query),
	);
	cleanups.push(
		render(
			() => (
				<SettingsView
					host={results}
					actions={actions}
					refresh={refresh}
					groups={groups}
					proxy={proxyMatchesQuery(query)}
					cloak={cloak}
					tools={tools}
				/>
			),
			results,
		),
	);
	return () => {
		for (const cleanup of cleanups.splice(0)) cleanup();
		disposeDataImportPreviews(results);
		disposeWispPrompts(results);
	};
}
