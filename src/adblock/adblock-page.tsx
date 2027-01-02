import '../settings/data-pages.scss';
import { createSignal, For, onSettled } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import {
	adblockFilterLists,
	adblockModes,
	getAdblockStatus,
	initializeAdblock,
	readAdblockCustomFilters,
	readAdblockLists,
	readAdblockMode,
	subscribeAdblock,
	updateAdblockLists,
	writeAdblockCustomFilters,
	writeAdblockLists,
	writeAdblockMode,
	type AdblockFilterList,
	type AdblockMode,
	type AdblockStatus,
} from './';
import { Button, Card, Empty, FieldCopy } from '../pages/ui';
import {
	blockedHostSuffixes,
	parseBlockedHosts,
	readCustomBlockedHosts,
	writeCustomBlockedHosts,
} from '../proxy/blocked-hosts';
import { errorMessageOr } from '../shared/utils';

function adblockStatusText(status: AdblockStatus): string {
	if (status.updating) return 'Updating filter lists...';
	const parts = [
		`${status.loadedLists.length} ${status.loadedLists.length === 1 ? 'list' : 'lists'}`,
		`${status.networkRules} network rules`,
		`${status.cosmeticRules} cosmetic rules`,
		`${status.blockedRequests} requests blocked`,
	];
	if (status.failedLists.length) {
		const names = status.failedLists.map(
			(id) => adblockFilterLists.find((list) => list.id === id)?.name ?? id,
		);
		parts.push(`Could not update: ${names.join(', ')}`);
	}
	return parts.join(' · ');
}

function adblockMatches(query: string): boolean {
	const keywords = [
		'adblock',
		'ads',
		'ad blockers',
		'trackers',
		'tracking',
		'blocking',
		'blocked',
		'filter',
		'filters',
		'filter lists',
		'lists',
		'cosmetic',
		'network',
		'custom filters',
		'blocked hosts',
		...adblockModes.map((mode) => `${mode.label} ${mode.description}`),
		...adblockFilterLists.map((list) => `${list.name} ${list.description}`),
	].join(' ');
	return !query || `Adblock ${keywords}`.toLowerCase().includes(query);
}

function BlockedHostsRow(): JSX.Element {
	let textarea!: HTMLTextAreaElement;
	const [status, setStatus] = createSignal('');

	function save() {
		try {
			const hosts = parseBlockedHosts(textarea.value);
			writeCustomBlockedHosts(hosts);
			textarea.value = hosts.join('\n');
			setStatus(`Saved ${hosts.length} blocked host(s).`);
		} catch (error) {
			setStatus(errorMessageOr(error, 'Could not save blocked hosts.'));
		}
	}

	function reset() {
		try {
			writeCustomBlockedHosts([]);
			textarea.value = '';
			setStatus('Blocked hosts reset.');
		} catch (error) {
			setStatus(errorMessageOr(error, 'Could not reset blocked hosts.'));
		}
	}

	return (
		<div class="nuggets-page-field nuggets-page-adblock-blocked">
			<FieldCopy
				label="Custom blocked hosts"
				description={`Built-in blocked hosts: ${blockedHostSuffixes.join(', ')}. Subdomains of blocked hosts are matched.`}
			/>
			<textarea
				ref={(element) => {
					textarea = element;
					element.value = readCustomBlockedHosts().join('\n');
				}}
				class="nuggets-page-blocked-hosts"
				aria-label="Custom blocked hosts"
				placeholder={'example.com\nads.example.org'}
				spellcheck="false"
			/>
			<div class="nuggets-page-proxy-actions">
				<Button className="nuggets-page-button" label="Save blocked hosts" action={save} />
				<Button
					className="nuggets-page-button"
					label="Reset blocked hosts"
					action={reset}
				/>
			</div>
			<p class="nuggets-page-hint" role="status" aria-live="polite">
				{status()}
			</p>
		</div>
	);
}

function FilterListRow(props: {
	list: AdblockFilterList;
	enabled: boolean;
	onError: (message: string) => void;
}): JSX.Element {
	function toggle(input: HTMLInputElement) {
		const checked = input.checked;
		const next = new Set(readAdblockLists());
		if (checked) next.add(props.list.id);
		else next.delete(props.list.id);
		try {
			writeAdblockLists([...next]);
		} catch (error) {
			input.checked = !checked;
			props.onError(errorMessageOr(error, 'Could not save filter lists.'));
			return;
		}
		void updateAdblockLists();
	}

	return (
		<div class="nuggets-page-field nuggets-page-adblock-list">
			<FieldCopy label={props.list.name} description={props.list.description} />
			<input
				class="nuggets-page-toggle"
				type="checkbox"
				role="switch"
				aria-label={props.list.name}
				checked={props.enabled}
				onChange={(event) => toggle(event.currentTarget)}
			/>
		</div>
	);
}

function CustomFiltersRow(): JSX.Element {
	let textarea!: HTMLTextAreaElement;
	const [status, setStatus] = createSignal('');

	function save() {
		try {
			writeAdblockCustomFilters(textarea.value);
			setStatus('Custom filters saved.');
		} catch (error) {
			setStatus(errorMessageOr(error, 'Could not save custom filters.'));
		}
	}

	function reset() {
		try {
			writeAdblockCustomFilters('');
			textarea.value = '';
			setStatus('Custom filters reset.');
		} catch (error) {
			setStatus(errorMessageOr(error, 'Could not reset custom filters.'));
		}
	}

	return (
		<div class="nuggets-page-field nuggets-page-adblock-custom-filters">
			<FieldCopy
				label="Custom filters"
				description="One uBlock/Adblock Plus filter per line, including network rules, exceptions, and element hiding rules."
			/>
			<textarea
				ref={(element) => {
					textarea = element;
					element.value = readAdblockCustomFilters();
				}}
				class="nuggets-page-custom-filters"
				aria-label="Custom filters"
				placeholder={'||ads.example.com^\n##.ad-banner'}
				spellcheck="false"
			/>
			<div class="nuggets-page-adblock-actions">
				<Button className="nuggets-page-button" label="Save custom filters" action={save} />
				<Button
					className="nuggets-page-button"
					label="Reset custom filters"
					action={reset}
				/>
			</div>
			<p class="nuggets-page-hint" role="status" aria-live="polite">
				{status()}
			</p>
		</div>
	);
}

function AdblockCard(): JSX.Element {
	let statusElement!: HTMLParagraphElement;
	const [status, setStatus] = createSignal(adblockStatusText(getAdblockStatus()));
	const [mode, setMode] = createSignal<AdblockMode>(readAdblockMode());
	const enabledLists = new Set(readAdblockLists());

	onSettled(() => {
		const unsubscribe = subscribeAdblock((value) => {
			if (!statusElement.isConnected) {
				unsubscribe();
				return;
			}
			setStatus(adblockStatusText(value));
		});
		return unsubscribe;
	});

	function changeMode(select: HTMLSelectElement) {
		const next = select.value as AdblockMode;
		try {
			writeAdblockMode(next);
			setMode(next);
		} catch (error) {
			select.value = readAdblockMode();
			setStatus(errorMessageOr(error, 'Could not save filtering mode.'));
		}
	}

	return (
		<Card title="Adblock">
			<div class="nuggets-page-field nuggets-page-adblock-mode">
				<FieldCopy
					label="Filtering mode"
					description={adblockModes.find((item) => item.id === mode())?.description ?? ''}
				/>
				<select
					aria-label="Filtering mode"
					value={mode()}
					onChange={(event) => changeMode(event.currentTarget)}
				>
					<For each={adblockModes}>
						{(item) => <option value={item.id}>{item.label}</option>}
					</For>
				</select>
			</div>
			<For each={adblockFilterLists}>
				{(list) => (
					<FilterListRow
						list={list}
						enabled={enabledLists.has(list.id)}
						onError={setStatus}
					/>
				)}
			</For>
			<div class="nuggets-page-adblock-actions">
				<Button
					className="nuggets-page-button"
					label="Update filter lists"
					action={() => void updateAdblockLists()}
				/>
			</div>
			<p
				ref={(element) => {
					statusElement = element;
				}}
				class="nuggets-page-hint nuggets-page-adblock-status"
				role="status"
				aria-live="polite"
			>
				{status()}
			</p>
			<CustomFiltersRow />
			<BlockedHostsRow />
		</Card>
	);
}

export function renderAdblockPage(results: HTMLElement, query: string): () => void {
	const matches = adblockMatches(query);
	if (matches) void initializeAdblock();
	let dispose: (() => void) | undefined = render(
		() =>
			matches ? (
				<AdblockCard />
			) : (
				<Empty symbol="search" title="No matching adblock settings" />
			),
		results,
	);
	return () => {
		dispose?.();
		dispose = undefined;
	};
}
