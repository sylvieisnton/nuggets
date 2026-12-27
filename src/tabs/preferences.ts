import { storage } from '../shared/storage';

export const compactTabsKey = 'compactTabs';
export const doubleClickCloseTabKey = 'doubleClickCloseTab';
export const legacyCompactTabsKey = 'flag:compact-tabs';
export const legacyDoubleClickCloseTabKey = 'flag:double-click-close-tab';

const legacyKeys: Record<string, string> = {
	[compactTabsKey]: legacyCompactTabsKey,
	[doubleClickCloseTabKey]: legacyDoubleClickCloseTabKey,
};

function tabPreferenceEnabled(key: string, legacyKey: string): boolean {
	const value = storage[key] ?? storage[legacyKey];
	return value === 'on';
}

export function compactTabsEnabled(): boolean {
	return tabPreferenceEnabled(compactTabsKey, legacyCompactTabsKey);
}

export function doubleClickCloseTabEnabled(): boolean {
	return tabPreferenceEnabled(doubleClickCloseTabKey, legacyDoubleClickCloseTabKey);
}

export function setTabPreference(key: string, enabled: boolean): void {
	storage[key] = enabled ? 'on' : 'off';
	const legacyKey = legacyKeys[key];
	if (legacyKey) delete storage[legacyKey];
}

export function applyCompactTabs(target: HTMLElement = document.body): boolean {
	const enabled = compactTabsEnabled();
	target.classList.toggle('compact-tabs', enabled);
	return enabled;
}
