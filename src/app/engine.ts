import { engineIcon, engines } from '../browser/address';
import type { StartDialogController } from '../new-tab/start-dialog';
import { icon } from '../shared/icons';
import { escapeHtml, setControlLabel } from '../shared/utils';
import { showPopup, type PopupEntry } from '../shared/popup-menu';
import { storage } from '../shared/storage';
import { $ } from './dom';

export function renderEngine() {
	const name = storage.engine || 'Bing';
	const engine = $('engine');
	setControlLabel(engine, `Change search engine (${name})`);
	engine.innerHTML =
		`<img src="${escapeHtml(engineIcon(name))}" alt="" draggable="false">` + icon('down');
	($('query') as HTMLInputElement).placeholder = `Search ${name} or enter a URL`;
}

export function bindEnginePicker(dialogController: StartDialogController) {
	const engineButton = $('engine');
	engineButton.addEventListener('click', () => {
		const current = storage.engine || 'Bing';
		const actions: PopupEntry[] = engines.map((name) => ({
			label: name,
			image: engineIcon(name),
			action: () => {
				storage.engine = name;
				renderEngine();
				$('query').focus();
			},
			current: name === current,
		}));
		actions.push('separator', {
			label: 'Manage search engines',
			icon: 'settings',
			action: dialogController.openEngineManager,
		});
		showPopup(engineButton, actions, { align: $('search') });
	});
}
