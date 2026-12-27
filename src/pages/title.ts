export const privateOuterTitle = 'Nuggets';

export function outerPageTitle(title: string | undefined, isPrivate: boolean): string {
	if (isPrivate) return privateOuterTitle;
	return title || 'Nuggets';
}
