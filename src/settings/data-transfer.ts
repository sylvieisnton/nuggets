import { defaultPanicUrl } from './cloak';
import { storage } from '../shared/storage';
import { dataFilename, type DataImportMode, type NuggetsData } from './data-transfer/model';
import { exportData, normalizePanicUrl } from './data-transfer/parse';
import { downloadFile } from '../shared/utils';

export {
	DATA_VERSION,
	dataFilename,
	maxTransferEntries,
	maxHistoryEntries,
	maxDownloadEntries,
	maxShortcutEntries,
	dataSettingKeys,
	dataSectionKeys,
	dataImportSections,
	dataImportSectionLabels,
} from './data-transfer/model';

export type {
	DataSettingKey,
	DataSectionKey,
	DataImportSection,
	DataEntry,
	DataShortcut,
	NuggetsData,
	AppliedDataCounts,
	DataImportPreview,
	DataImportMode,
	DataImportOptions,
} from './data-transfer/model';

export { normalizePanicUrl, exportData, parseDataImport } from './data-transfer/parse';

export { previewDataImport, applyDataImport } from './data-transfer/import';

export function pendingPanicUrlChange(
	data: Pick<NuggetsData, 'settings'>,
	mode: DataImportMode = 'replace',
	store: Record<string, string | undefined> = storage,
): { current?: string; next: string } | undefined {
	const raw = data.settings?.cloakPanicUrl;
	if (typeof raw !== 'string') return undefined;
	const next = normalizePanicUrl(raw);
	if (!next) return undefined;
	if (mode === 'merge' && store.cloakPanicUrl !== undefined) return undefined;
	const stored = store.cloakPanicUrl;
	const current = stored === undefined ? defaultPanicUrl : (normalizePanicUrl(stored) ?? stored);
	if (current === next) return undefined;
	return { current, next };
}

export function downloadData(data: NuggetsData = exportData(), filename = dataFilename): void {
	downloadFile(JSON.stringify(data, null, 2), filename, 'application/json');
}
