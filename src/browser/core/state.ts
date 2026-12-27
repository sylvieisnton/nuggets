import type { GameAudio } from '../../games/audio';
import type { TabTrail } from '../../pages/routes';
import type { createProxyFrame } from '../../proxy';
import { privateTabTitle } from '../../tabs/private';
import type { TabGroup } from '../../tabs/groups';
import { defaultSplitRatio, type SplitLayout } from '../../tabs/split';

export type Page = { url: string; title: string };
type Frame = Awaited<ReturnType<typeof createProxyFrame>>;
export type Session = {
	page: Page;
	origin?: Page;
	diverged?: boolean;
	pending?: string;
	frame?: Frame;
	loading?: boolean;
	restoring?: boolean;
	silent?: boolean;
	traversing?: boolean;
	favicon?: string;
	faviconData?: string;
	visitTime?: number;
};
export type Tab = {
	tabId: string;
	button: HTMLButtonElement;
	title: HTMLElement;
	icon: HTMLElement;
	privateIcon: HTMLElement;
	audioButton: HTMLElement;
	sleepIcon: HTMLElement;
	closeButton: HTMLElement;
	pinned: boolean;
	private: boolean;
	group?: string;
	muted: boolean;
	manualMuted?: boolean;
	playing: boolean;
	sleeping: boolean;
	dirtyDocuments: Set<Document>;
	lastActive: number;
	audio: GameAudio;
	session: Session;
	query?: string;
	address?: string;
	local?: Page;
	zoom?: number;
	trail: TabTrail;
};

export type ClosedTab = {
	url: string;
	title: string;
	pinned: boolean;
	index: number;
	closedAt: number;
	icon: string;
};

export type GroupStripItem = { kind: 'group'; group: TabGroup };
export type StripItem = Tab | GroupStripItem;
export type SplitPair = { first: Tab; second: Tab };

export type VisibleTab = {
	button: HTMLButtonElement;
	url: string;
	private: boolean;
	pane: 0 | 1;
	active: boolean;
};

export type BrowserUI = {
	tabs: HTMLElement;
	newTab: HTMLButtonElement;
	back: HTMLButtonElement;
	forward: HTMLButtonElement;
	reload: HTMLButtonElement;
	home: HTMLButtonElement;
	address: HTMLInputElement;
	navigation: HTMLFormElement;
	start: HTMLElement;
	query: HTMLInputElement;
	search: HTMLFormElement;
	frames: HTMLElement;
	internal: HTMLElement;
};

export type BrowserElements = { [K in keyof BrowserUI]: BrowserUI[K] | null };

export const startPage: Page = { url: '', title: 'New Tab' };
export const privateStartPage: Page = { url: '', title: privateTabTitle };
export const sleepSweepInterval = 15000;

export const browserState = {
	tabs: [] as Tab[],
	closed: [] as ClosedTab[],
	groups: new Map<string, TabGroup>(),
	groupViews: new Map<string, GroupStripItem>(),
	active: undefined as Tab | undefined,
	sessionReady: false,
	tabSequence: 0,
	splits: [] as SplitPair[],
	splitRatio: defaultSplitRatio,
	splitPreference: undefined as SplitLayout | undefined,
	splitEmptyMounted: false,
	splitPlaceholderPeer: undefined as Tab | undefined,
	ui: undefined as BrowserUI | undefined,
};

export function displayed(tab: Tab): Page {
	if (tab.local) return tab.local;
	const { page, pending } = tab.session;
	return pending && pending !== page.url ? { url: pending, title: pending } : page;
}
