import { openPrompt } from './games-dialogs/prompt';
import { clearGamePlaytime } from './preferences';

export {
	openCollectionsDialog,
	openDeleteCollectionDialog,
	openNewCollectionDialog,
	openRenameCollectionDialog,
} from './games-dialogs/collections';
export { disposeGameDialogs } from './games-dialogs/prompt';
export { openSavesDialog } from './games-dialogs/saves';

export function openClearPlaytimeDialog(
	parent: HTMLElement,
	options: { syncPreferences: () => void; notify: (message: string) => void },
): () => void {
	return openPrompt({
		parent,
		title: 'Clear playtime?',
		submit: 'Clear playtime',
		children: () => (
			<p class="nuggets-page-games-collection-confirm">
				Clear playtime for every game in the library?
			</p>
		),
		onSubmit: (event, handles) => {
			event.preventDefault();
			clearGamePlaytime();
			handles.dialog.close();
			options.syncPreferences();
			options.notify('Playtime cleared');
		},
	}).dispose;
}
