import { proxyPrefix } from './paths.ts';

export const claimMessage = 'claim';

export function proxyTargetPattern(): RegExp {
	const prefix = proxyPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`^${prefix}[^/]+/[^/]+/(.+)$`);
}
