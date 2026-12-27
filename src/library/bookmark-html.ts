import './bookmark-html.scss';

export { bookmarkFolderSeparator } from './bookmarks';

export {
	bookmarkExportGuide,
	bookmarksFilename,
	emptyBookmarkImportSummary,
	maxBookmarkHtmlBytes,
	maxBookmarkHtmlSizeLabel,
	maxImportedBookmarks,
	type BookmarkImportResult,
	type BookmarkImportSummary,
	type ParsedBookmarkFile,
} from './bookmark-html/constants';

export {
	parseBookmarkAddedTime,
	parseBookmarkDocument,
	parseBookmarksHtml,
} from './bookmark-html/parse';

export {
	bookmarkFileTooLargeResult,
	importBookmarksHtml,
	mergeImportedBookmarks,
	summarizeBookmarkImport,
} from './bookmark-html/import';

export { downloadBookmarksHtml, renderBookmarksHtml } from './bookmark-html/export';
