export function sectionId(title: string): string {
	return title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

export type FieldCopyOptions = {
	description?: string;
	value?: string;
};

export type FieldRowOptions = FieldCopyOptions & { tag?: 'label' | 'div' };

export * from './shell-ui';
