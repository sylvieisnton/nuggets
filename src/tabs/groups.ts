export const groupColors = [
	{ id: 'blue', label: 'Blue', value: '#4f8cff' },
	{ id: 'purple', label: 'Purple', value: '#a06bff' },
	{ id: 'pink', label: 'Pink', value: '#ff6bb5' },
	{ id: 'red', label: 'Red', value: '#ff5f6d' },
	{ id: 'orange', label: 'Orange', value: '#ff9f43' },
	{ id: 'yellow', label: 'Yellow', value: '#f5c542' },
	{ id: 'green', label: 'Green', value: '#35c27a' },
	{ id: 'teal', label: 'Teal', value: '#2bb8b0' },
] as const;

export type GroupColorId = (typeof groupColors)[number]['id'];

export const defaultGroupColor: GroupColorId = 'blue';
export const defaultGroupName = 'Group';
export const maxGroupNameLength = 32;
const maxGroupIdLength = 64;
const maxSessionGroups = 50;

export type TabGroup = {
	id: string;
	name: string;
	color: GroupColorId;
	collapsed: boolean;
};

export type SessionGroup = {
	id: string;
	name: string;
	color: GroupColorId;
	collapsed?: boolean;
};

export type GroupableTab = {
	pinned?: boolean;
	group?: string;
};

export function normalizeGroupColor(value: unknown): GroupColorId {
	if (typeof value === 'string') {
		const wanted = value.trim().toLowerCase();
		const match = groupColors.find((color) => color.id === wanted);
		if (match) return match.id;
	}
	return defaultGroupColor;
}

export function groupColorValue(color: string): string {
	return (groupColors.find((entry) => entry.id === color) ?? groupColors[0]).value;
}

export function groupColorLabel(color: string): string {
	return (groupColors.find((entry) => entry.id === color) ?? groupColors[0]).label;
}

export function normalizeGroupName(value: unknown): string {
	const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
	return (text || defaultGroupName).slice(0, maxGroupNameLength);
}

export function normalizeGroupId(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const id = value.trim();
	if (!id || id.length > maxGroupIdLength) return undefined;
	return id;
}

let groupSequence = 0;

export function createGroupId(existing: Iterable<string> = []): string {
	const taken = new Set(existing);
	let candidate: string;
	do {
		groupSequence += 1;
		candidate = `g-${Date.now().toString(36)}-${groupSequence.toString(36)}`;
	} while (taken.has(candidate));
	return candidate;
}

export function normalizeSessionGroups(value: unknown): SessionGroup[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	const result: SessionGroup[] = [];
	for (const item of value) {
		if (!item || typeof item !== 'object') continue;
		const candidate = item as Record<string, unknown>;
		const id = normalizeGroupId(candidate.id);
		if (!id || seen.has(id)) continue;
		seen.add(id);
		const group: SessionGroup = {
			id,
			name: normalizeGroupName(candidate.name),
			color: normalizeGroupColor(candidate.color),
		};
		if (candidate.collapsed === true) group.collapsed = true;
		result.push(group);
		if (result.length >= maxSessionGroups) break;
	}
	return result;
}

export function groupRange(
	tabs: readonly GroupableTab[],
	groupId: string,
): { start: number; end: number } | undefined {
	if (!groupId) return undefined;
	let start = -1;
	let end = -1;
	for (let index = 0; index < tabs.length; index += 1) {
		if (tabs[index].group !== groupId) continue;
		if (start === -1) start = index;
		end = index;
	}
	if (start === -1) return undefined;
	return { start, end };
}

export function resolveTabPlacement<T extends GroupableTab>(
	tabs: readonly T[],
	desired: number,
	tab: GroupableTab,
): number {
	const length = tabs.length;
	let index = Math.max(
		0,
		Math.min(Number.isFinite(desired) ? Math.round(desired) : length, length),
	);
	const pinnedCount = tabs.filter((item) => item.pinned === true).length;
	if (tab.pinned === true) return Math.min(index, pinnedCount);
	index = Math.max(pinnedCount, index);
	if (tab.group) {
		const range = groupRange(tabs, tab.group);
		if (range) return Math.max(range.start, Math.min(index, range.end + 1));
	}
	for (let guard = 0; guard <= tabs.length; guard += 1) {
		let changed = false;
		let start = 0;
		while (start < tabs.length) {
			const groupId = tabs[start].group;
			if (!groupId) {
				start += 1;
				continue;
			}
			let end = start;
			while (end + 1 < tabs.length && tabs[end + 1].group === groupId) end += 1;
			if (index > start && index <= end) {
				const toStart = index - start;
				const toEnd = end + 1 - index;
				index = toStart <= toEnd ? start : end + 1;
				changed = true;
			}
			start = end + 1;
		}
		if (!changed) break;
	}
	return index;
}

export function orderGroupedTabs<T extends GroupableTab>(tabs: readonly T[]): T[] {
	const result: T[] = [];
	const emitted = new Set<string>();
	for (const tab of tabs) {
		if (tab.pinned || !tab.group) {
			result.push(tab);
			continue;
		}
		if (emitted.has(tab.group)) continue;
		emitted.add(tab.group);
		result.push(...tabs.filter((item) => !item.pinned && item.group === tab.group));
	}
	return result;
}

export function groupsAreContiguous(tabs: readonly GroupableTab[]): boolean {
	const seen = new Set<string>();
	let previous: string | undefined;
	for (const tab of tabs) {
		const group = tab.pinned ? undefined : tab.group;
		if (!group) {
			previous = undefined;
			continue;
		}
		if (group === previous) continue;
		if (seen.has(group)) return false;
		seen.add(group);
		previous = group;
	}
	return true;
}

export function groupHeaderLabel(
	group: Pick<TabGroup, 'name' | 'collapsed'>,
	count: number,
): string {
	const tabsLabel = `${count} ${count === 1 ? 'tab' : 'tabs'}`;
	return `${group.name} group, ${tabsLabel}, ${group.collapsed ? 'collapsed' : 'expanded'}`;
}
