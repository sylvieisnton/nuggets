import '../../settings/data-pages.scss';
import { createMemo, createSignal, flush, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { orderedCards } from '../../pages/ui';
import { routes } from '../../pages/routes';
import { dismissContextMenu } from '../../shared/context-menu';
import { storage } from '../../shared/storage';
import {
	preferenceEnabled,
	setPreference,
	type TogglePreferenceKey,
} from '../../shared/preferences';
import {
	buildEditedTheme,
	deleteCustomTheme,
	importCustomThemes,
	readCustomThemes,
	resolveThemeDefinition,
	saveCustomTheme,
} from '../custom-themes';
import {
	customBackgroundImage,
	defaultTheme,
	isBase64ImageDataUrl,
	normalizeThemeColor,
	themeForScheme,
	type ThemeDefinition,
} from '../theme-presets';
import { activeThemeScheme, readThemeMode } from '../theme-mode';
import { themeGalleryItems } from '../theme-gallery';
import { wallpaperControls, wallpaperTheme } from '../wallpaper';
import {
	compactTabsEnabled,
	compactTabsKey,
	doubleClickCloseTabEnabled,
	doubleClickCloseTabKey,
	setTabPreference,
} from '../../tabs/preferences';
import {
	backgroundImageSaveError,
	bundledWallpapers,
	maxBackgroundImageBytes,
	saveBackgroundImage,
} from './background-image';
import { CustomThemesCard } from './custom-themes-card';
import { newDraft, type Draft } from './draft';
import { AppearanceCard, NewTabCard, TabsCard } from './preference-cards';
import { syncPreview } from './preview';
import { ThemesCard } from './themes-card';
import { downloadThemes, themeFilename } from './theme-export';
import type { Actions, CustomizeRefs, CustomizeViewState } from './state';

type CustomizeViewProps = {
	actions: Actions;
	compact: boolean | undefined;
	register: (preview: () => HTMLElement, sync: () => void) => void;
};

export function CustomizeView(props: CustomizeViewProps): JSX.Element {
	const refs = {} as CustomizeRefs;

	const controls = wallpaperControls(() => {
		updateDraft({ active: false });
		changed();
	});
	const initialDraft = newDraft();
	const [draft, setDraft] = createSignal(initialDraft);
	const [revision, setRevision] = createSignal(0);
	const [status, setStatus] = createSignal('');
	const [imageNote, setImageNote] = createSignal(
		isBase64ImageDataUrl((storage.themeImage ?? '').trim()) ? 'Uploaded image.' : '',
	);

	const view = createMemo((): CustomizeViewState => {
		revision();
		const saved = readCustomThemes();
		const activeName = wallpaperTheme();
		const backgroundMode = controls.mode.value;
		return {
			saved,
			activeName,
			items: themeGalleryItems(saved),
			scheme: activeThemeScheme(),
			mode: readThemeMode(),
			showImageRow: backgroundMode === 'Custom',
			showColorRow:
				backgroundMode === 'Solid color' ||
				(backgroundMode === 'Default' &&
					resolveThemeDefinition(activeName).editableColor === true),
			tiles: preferenceEnabled('tiles'),
			clock: preferenceEnabled('clock'),
			roundedCorners: preferenceEnabled('roundedCorners'),
			motion: preferenceEnabled('motion'),
			compactTabs: compactTabsEnabled(),
			doubleClickCloseTab: doubleClickCloseTabEnabled(),
		};
	});

	syncPreview(refs, view, draft);

	function updateDraft(patch: Partial<Draft>) {
		setDraft((current) => ({ ...current, ...patch }));
	}

	function loadDraft(next: Draft) {
		refs.nameInput.value = next.name;
		refs.backgroundInput.value = next.background;
		refs.imageInput.value = next.image;
		refs.accentInput.value = next.accent;
		setDraft(next);
	}

	function syncImageControls() {
		const stored = (storage.themeImage ?? '').trim();
		const match = bundledWallpapers.find((item) => item.image === stored);
		if (document.activeElement !== refs.bundledSelect) {
			refs.bundledSelect.value = match ? match.image : '';
		}
		if (isBase64ImageDataUrl(stored)) setImageNote('Uploaded image.');
		else setImageNote((note) => (note === 'Uploaded image.' ? '' : note));
	}

	function resync() {
		dismissContextMenu();
		setRevision((value) => value + 1);
		syncImageControls();
		flush();
	}

	function changed() {
		resync();
		props.actions.changed();
	}

	function changePreference(key: TogglePreferenceKey, checked: boolean) {
		setPreference(key, checked);
		changed();
	}

	function setCustomBackgroundImage(image: string, message = '') {
		if (!saveBackgroundImage(image)) {
			setImageNote(backgroundImageSaveError);
			return;
		}
		updateDraft({ active: false });
		controls.sync();
		changed();
		setImageNote(message);
	}

	function chooseBundledWallpaper() {
		const value = refs.bundledSelect.value;
		if (!value) return;
		const chosen = bundledWallpapers.find((wallpaper) => wallpaper.image === value);
		setCustomBackgroundImage(value, chosen ? `${chosen.name} wallpaper selected.` : '');
	}

	function uploadImage() {
		const file = refs.imageFileInput.files?.[0];
		refs.imageFileInput.value = '';
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			setImageNote('Choose an image file.');
			return;
		}
		if (file.size > maxBackgroundImageBytes) {
			setImageNote('Image must be 4 MB or smaller.');
			return;
		}
		const reader = new FileReader();
		reader.onload = () => {
			const raw = typeof reader.result === 'string' ? reader.result : '';
			const image = customBackgroundImage(raw);
			if (!image || !isBase64ImageDataUrl(image)) {
				setImageNote('Could not use the selected image.');
				return;
			}
			setCustomBackgroundImage(image, 'Uploaded image.');
		};
		reader.onerror = () => {
			setImageNote('Could not read the image.');
		};
		reader.readAsDataURL(file);
	}

	async function importThemes() {
		const file = refs.importInput.files?.[0];
		refs.importInput.value = '';
		if (!file) return;
		try {
			const text = await file.text();
			const { imported } = importCustomThemes(text);
			controls.sync();
			changed();
			setStatus(`Imported ${imported.length} ${imported.length === 1 ? 'theme' : 'themes'}.`);
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Could not import themes.');
		}
	}

	function exportAllThemes() {
		const saved = readCustomThemes();
		if (!saved.length) return;
		downloadThemes(saved);
		setStatus(`Exported ${saved.length} custom ${saved.length === 1 ? 'theme' : 'themes'}.`);
	}

	function saveTheme() {
		try {
			const fields = {
				background: refs.backgroundInput.value,
				image: refs.imageInput.value.trim() || draft().imageData || '',
				accent: refs.accentInput.value,
			};
			const { editingName: previousName, loaded } = draft();
			const theme = buildEditedTheme(
				{ name: refs.nameInput.value, ...fields },
				{ name: previousName, loaded },
			);
			saveCustomTheme(theme);
			if (previousName && previousName.toLowerCase() !== theme.name.toLowerCase()) {
				deleteCustomTheme(previousName);
			}
			storage.theme = theme.name;
			storage.themeBackground = 'Default';
			delete storage.accent;
			updateDraft({ editingName: theme.name, loaded: fields, active: false });
			controls.sync();
			changed();
			setStatus(`Saved ${theme.name}.`);
		} catch (error) {
			setStatus(error instanceof Error ? error.message : 'Could not save the custom theme.');
		}
	}

	function exportTheme(theme: ThemeDefinition) {
		downloadThemes([theme], themeFilename(theme.name));
		setStatus(`Exported ${theme.name}.`);
	}

	function selectTheme(name: string) {
		updateDraft({ active: false });
		storage.theme = name;
		controls.sync();
		changed();
		setStatus(`Selected ${name}.`);
	}

	function editCustomTheme(theme: ThemeDefinition) {
		const look = themeForScheme(theme, activeThemeScheme());
		const image = look.background.image ?? '';
		const imageData = isBase64ImageDataUrl(image) ? image : undefined;
		const background = normalizeThemeColor(look.background.color);
		const accent = normalizeThemeColor(look.accent);
		loadDraft({
			name: theme.name,
			background,
			image: imageData ? '' : image,
			accent,
			loaded: { background, image, accent },
			imageData,
			editingName: theme.name,
			active: true,
		});
		refs.nameInput.focus();
		setStatus(`Editing ${theme.name}.`);
		flush();
	}

	function startNewTheme(focus = true) {
		loadDraft(newDraft());
		setStatus('');
		if (focus) refs.nameInput.focus();
		flush();
	}

	function removeCustomTheme(theme: ThemeDefinition) {
		const wasActive = storage.theme === theme.name;
		const wasEditing = draft().editingName === theme.name;
		deleteCustomTheme(theme.name);
		if (wasActive) storage.theme = defaultTheme;
		if (wasActive || wasEditing) startNewTheme(false);
		controls.sync();
		changed();
		setStatus(`Deleted ${theme.name}.`);
	}

	function changeMode() {
		updateDraft({ active: false });
		controls.sync();
		changed();
	}

	function onNameInput(value: string) {
		setStatus('');
		updateDraft({ name: value });
	}

	function onBackgroundInput(value: string) {
		setStatus('');
		updateDraft({ background: value, active: true });
	}

	function onImageInput(value: string) {
		setStatus('');
		updateDraft({ image: value, imageData: undefined, active: true });
	}

	function onAccentInput(value: string) {
		setStatus('');
		updateDraft({ accent: value, active: true });
	}

	onSettled(() => syncImageControls());
	props.register(
		() => refs.preview,
		() => {
			controls.sync();
			resync();
		},
	);

	return orderedCards(routes.customize.cards, {
		themes: () => (
			<ThemesCard
				compact={props.compact}
				view={view}
				controls={controls}
				imageNote={imageNote}
				refs={refs}
				onSelectTheme={selectTheme}
				onModeChange={changeMode}
				onBundledWallpaperChange={chooseBundledWallpaper}
				onUploadImage={uploadImage}
			/>
		),
		customThemes: () => (
			<CustomThemesCard
				view={view}
				draft={draft}
				status={status}
				initialDraft={initialDraft}
				refs={refs}
				onUseTheme={selectTheme}
				onEditTheme={editCustomTheme}
				onExportTheme={exportTheme}
				onDeleteTheme={removeCustomTheme}
				onExportAll={exportAllThemes}
				onImport={importThemes}
				onStartNew={() => startNewTheme()}
				onNameInput={onNameInput}
				onBackgroundInput={onBackgroundInput}
				onImageInput={onImageInput}
				onAccentInput={onAccentInput}
				onSave={saveTheme}
			/>
		),
		appearance: () => (
			<AppearanceCard
				view={view}
				onRoundedCornersChange={(checked) => changePreference('roundedCorners', checked)}
				onMotionChange={(checked) => changePreference('motion', checked)}
			/>
		),
		tabs: () => (
			<TabsCard
				view={view}
				onCompactTabsChange={(checked) => {
					setTabPreference(compactTabsKey, checked);
					changed();
				}}
				onDoubleClickCloseTabsChange={(checked) => {
					setTabPreference(doubleClickCloseTabKey, checked);
					changed();
				}}
			/>
		),
		newTab: () => (
			<NewTabCard
				view={view}
				onTilesChange={(checked) => changePreference('tiles', checked)}
				onClockChange={(checked) => changePreference('clock', checked)}
			/>
		),
	});
}
