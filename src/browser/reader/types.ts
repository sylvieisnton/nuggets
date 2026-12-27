export const readerAllowedTags = [
	'p',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'ul',
	'ol',
	'li',
	'blockquote',
	'pre',
	'code',
	'em',
	'strong',
	'a',
	'img',
	'figure',
	'figcaption',
] as const;

export type ReaderTag = (typeof readerAllowedTags)[number];

type ReaderTextNode = {
	type: 'text';
	text: string;
};

export type ReaderElementNode = {
	type: 'element';
	tag: ReaderTag;
	children: ReaderNode[];
	href?: string;
	src?: string;
	imageTarget?: string;
	alt?: string;
};

export type ReaderNode = ReaderTextNode | ReaderElementNode;

export type ReaderArticle = {
	title: string;
	site: string;
	url: string;
	nodes: ReaderNode[];
};

export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderWidth = 'narrow' | 'medium' | 'wide';

export type ReaderSettings = {
	fontSize: number;
	width: ReaderWidth;
	theme: ReaderTheme;
};

export type ReaderExtractOptions = {
	pageUrl?: string;
	appOrigin?: string;
};

export type ReaderRenderOptions = {
	onLinkClick?: (url: string) => void;
	onLinkNewTab?: (url: string) => void;
	resolveLinkHref?: (url: string) => string | undefined;
	appOrigin?: string;
};
