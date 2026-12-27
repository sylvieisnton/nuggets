import type { JSX } from '@solidjs/web';
import { readBookmarkFolders, readBookmarks } from '../bookmarks';
import { downloadBookmarksHtml } from '../bookmark-html';
import type { LibraryModel } from '../library-model';
import { Glyph } from '../../pages/ui';
import { notify } from '../../shared/utils';

type ToolsContext = {
	addBookmark: () => void;
	model: () => LibraryModel | undefined;
	getImportInput: () => HTMLInputElement | undefined;
	setImportInput: (input: HTMLInputElement) => void;
	importFile: (file: File) => Promise<void>;
};

export function bookmarkTools(context: ToolsContext): JSX.Element {
	return (
		<>
			<button type="button" class="nuggets-page-primary" onClick={context.addBookmark}>
				<Glyph name="plus" />
				Add bookmark
			</button>
			<button
				type="button"
				class="nuggets-page-button"
				onClick={() => context.getImportInput()?.click()}
			>
				<Glyph name="upload" />
				Import bookmarks
			</button>
			<button
				type="button"
				class="nuggets-page-button"
				disabled={context.model() !== undefined && !context.model()!.total}
				onClick={() => {
					downloadBookmarksHtml(readBookmarks(), readBookmarkFolders());
					notify('Bookmarks exported');
				}}
			>
				<Glyph name="file-down" />
				Export bookmarks
			</button>
			<input
				ref={(element) => context.setImportInput(element)}
				type="file"
				accept=".html,.htm,text/html"
				hidden
				aria-label="Import bookmarks file"
				onChange={(event) => {
					const input = event.currentTarget;
					const file = input.files?.[0];
					input.value = '';
					if (file) void context.importFile(file);
				}}
			/>
		</>
	);
}
