export const privateTabTitle = 'New Private Tab';

export const privateTabNotice = 'Not saved to history or restored.';

export function isPrivateTab(tab: { private?: boolean } | undefined): boolean {
	return tab?.private === true;
}

export function isPersistedTab(tab: { private?: boolean } | undefined): boolean {
	return !isPrivateTab(tab);
}

let activeTabPrivate = false;

export function setActiveTabPrivate(value: boolean): void {
	activeTabPrivate = value;
}

export function activeTabIsPrivate(): boolean {
	return activeTabPrivate;
}
