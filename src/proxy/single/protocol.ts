import type { SerializedImportMap } from './imports';

export const channel = '__nuggetsFrame';

export type ModuleSources = Record<string, readonly [source: string, type: string]>;

export type RuntimeConfig = {
	url: string;
	base: string;
	depth: number;
	modules: ModuleSources;
	imports: SerializedImportMap;
	cookies: string;
	local: Record<string, string>;
	session: Record<string, string>;
};

export type ResourceKind = 'script' | 'style' | 'asset';

export type ResourceReply = { body: ArrayBuffer; type: string };

export type FetchReply = {
	url: string;
	status: number;
	statusText: string;
	headers: [string, string][];
	body: ArrayBuffer;
};

export type FrameRequests = {
	fetch: {
		args: {
			url: string;
			method: string;
			headers: [string, string][];
			body: ArrayBuffer | null;
			credentials: string;
		};
		reply: FetchReply;
	};
	resource: { args: { url: string; kind: ResourceKind }; reply: ResourceReply };
	modules: { args: { url: string; known: string[]; source?: string }; reply: ModuleSources };
	document: { args: { url: string; depth: number }; reply: string };
};

export type SocketData = string | ArrayBuffer;

export type FrameEvents = {
	navigate: {
		url: string;
		method?: string;
		body?: ArrayBuffer;
		contentType?: string;
		newTab?: boolean;
	};
	url: { url: string; replace: boolean };
	title: { title: string };
	storage: { area: 'local' | 'session'; entries: Record<string, string> };
	cookie: { cookie: string };
	focus: Record<string, never>;
	key: {
		key: string;
		code: string;
		ctrlKey: boolean;
		metaKey: boolean;
		altKey: boolean;
		shiftKey: boolean;
	};
	socketOpen: { socket: string; url: string; protocols: string[] };
	socketSend: { socket: string; data: SocketData };
	socketClose: { socket: string; code: number; reason: string };
};

export type SocketMessage =
	| { socket: string; type: 'open'; protocol: string; extensions: string }
	| { socket: string; type: 'message'; data: SocketData }
	| { socket: string; type: 'close'; code: number; reason: string }
	| { socket: string; type: 'error' };
