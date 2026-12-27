import { createSignal, For } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import { Card, FieldRow, Glyph, orderedCards } from './ui';
import { VERSION } from '../shared/version';
import { routes } from './routes';
import { notify } from '../shared/utils';

type Actions = { open: (value: string) => void; newTab: (value: string) => void };

const projects = [
	['Scramjet', 'https://github.com/MercuryWorkshop/scramjet'],
	['Proxy Transports', 'https://github.com/MercuryWorkshop/proxy-transports'],
	['libcurl Transport', 'https://github.com/MercuryWorkshop/libcurl-transport'],
	['FinalWisp', 'https://github.com/theogbob/finalwisp'],
	['Lucide', 'https://lucide.dev/'],
] as const;

function diagnostics() {
	return [
		`Nuggets ${VERSION}`,
		`Mode: ${import.meta.env.MODE}`,
		`Origin: ${location.origin}`,
		`Platform: ${navigator.platform}`,
		`User agent: ${navigator.userAgent}`,
		`Service worker: ${navigator.serviceWorker?.controller ? 'active' : 'not controlling this page'}`,
	].join('\n');
}

function copyDiagnostics() {
	navigator.clipboard.writeText(diagnostics()).then(
		() => notify('Diagnostics copied'),
		() => notify('Could not copy diagnostics'),
	);
}

function AboutPage(props: { actions: Actions }): JSX.Element {
	const [storageUsed, setStorageUsed] = createSignal('Checking…');
	navigator.storage
		?.estimate()
		.then(({ usage = 0, quota = 0 }) => {
			setStorageUsed(
				`${(usage / 1024 ** 2).toFixed(1)} MB used of ${(quota / 1024 ** 3).toFixed(1)} GB`,
			);
		})
		.catch(() => setStorageUsed('Not available in this browser'));

	return orderedCards(routes.about.cards, {
		diagnostics: () => (
			<Card title={routes.about.cards.diagnostics}>
				<FieldRow
					tag="div"
					label="Version"
					value={`${VERSION} (${import.meta.env.MODE})`}
				/>
				<FieldRow tag="div" label="Origin" value={location.origin} />
				<FieldRow tag="div" label="Platform" value={navigator.platform || 'Unknown'} />
				<FieldRow tag="div" label="User agent" value={navigator.userAgent} />
				<FieldRow
					tag="div"
					label="Proxy worker"
					value={
						navigator.serviceWorker?.controller
							? 'Active and controlling this page'
							: 'Not controlling this page'
					}
				/>
				<FieldRow tag="div" label="Storage used" value={storageUsed()} />
				<button type="button" class="nuggets-page-button" onClick={copyDiagnostics}>
					<Glyph name="copy" />
					Copy diagnostics
				</button>
			</Card>
		),
		builtWith: () => (
			<Card title={routes.about.cards.builtWith}>
				<For each={projects}>
					{([name, url]) => (
						<FieldRow tag="div" label={name}>
							<button
								type="button"
								class="nuggets-page-button"
								onClick={() => props.actions.newTab(url)}
							>
								Open
							</button>
						</FieldRow>
					)}
				</For>
			</Card>
		),
	});
}

export function renderAbout(results: HTMLElement, actions: Actions): () => void {
	return render(() => <AboutPage actions={actions} />, results);
}
