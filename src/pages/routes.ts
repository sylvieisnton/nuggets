type PageDefinition = {
	readonly title: string;
	readonly icon: string;
	readonly keywords: readonly string[];
	readonly aliases?: readonly string[];
	readonly cards?: Readonly<Record<string, string>>;
};

export const routes = {
	bookmarks: {
		title: 'Bookmarks',
		icon: 'bookmark',
		keywords: ['saved', 'favorites'],
	},
	history: {
		title: 'History',
		icon: 'history',
		keywords: ['visited', 'recent'],
	},
	downloads: {
		title: 'Downloads',
		icon: 'download',
		keywords: ['files'],
	},
	games: {
		title: 'Games',
		icon: 'gamepad',
		keywords: ['play', 'arcade'],
	},
	customize: {
		title: 'Customize',
		icon: 'paintbrush',
		keywords: ['theme', 'appearance', 'wallpaper', 'background', 'color'],
		cards: {
			themes: 'Themes',
			customThemes: 'Custom themes',
			appearance: 'Appearance',
			tabs: 'Tabs',
			newTab: 'New tab',
		},
	},
	adblock: {
		title: 'Adblock',
		icon: 'shield',
		keywords: ['ads', 'blocker', 'filters'],
	},
	settings: {
		title: 'Settings',
		icon: 'settings',
		keywords: ['preferences', 'options', 'configuration'],
		cards: {
			browser: 'Browser',
			proxy: 'Proxy',
			privacy: 'Privacy',
			data: 'Data',
		},
	},
	about: {
		title: 'About',
		icon: 'info',
		keywords: ['version', 'info'],
		aliases: ['version'],
		cards: {
			author: 'Made by sylvieisnton',
			diagnostics: 'Version and diagnostics',
			builtWith: 'Built with',
		},
	},
} as const satisfies Record<string, PageDefinition>;

export type Route = keyof typeof routes;

export const routeKeys = Object.keys(routes) as Route[];

export function pageDefinition(route: Route): PageDefinition {
	return routes[route];
}

export function internalUrl(route: Route): string {
	return `nuggets://${route}`;
}

export function isInternalUrl(value: string): boolean {
	return /^(?:nuggets|chrome):/i.test(value.trim());
}

export function internalRoute(url: string): Route | undefined {
	const name = url.match(/^(?:nuggets|chrome):\/\/([a-z]+)\/?$/i)?.[1]?.toLowerCase();
	if (!name) return undefined;
	return routeKeys.find(
		(route) => route === name || pageDefinition(route).aliases?.includes(name) === true,
	);
}

export class TabTrail {
	private past: string[] = [];
	private future: string[] = [];

	get canBack() {
		return this.past.length > 0;
	}
	get canForward() {
		return this.future.length > 0;
	}

	push(current: string, next: string) {
		if (current === next) return;
		this.future.length = 0;
		this.past.push(current);
		if (this.past.length > 150) this.past.shift();
	}

	step(current: string, direction: 'back' | 'forward') {
		const [from, to] =
			direction === 'back' ? [this.past, this.future] : [this.future, this.past];
		const target = from.pop();
		if (target !== undefined) to.push(current);
		return target;
	}

	traverse(current: string, target: string): boolean {
		if (current === target) return false;
		const backIndex = this.past.lastIndexOf(target);
		if (backIndex !== -1) {
			const removed = this.past.splice(backIndex);
			const between = removed.slice(1);
			this.future.push(current, ...between.reverse());
			return true;
		}
		const forwardIndex = this.future.lastIndexOf(target);
		if (forwardIndex !== -1) {
			const consumed = this.future.splice(forwardIndex);
			this.past.push(current, ...consumed.slice(1).reverse());
			if (this.past.length > 150) this.past.splice(0, this.past.length - 150);
			return true;
		}
		return false;
	}
}
