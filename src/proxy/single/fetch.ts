import { relayFetch } from './network';

const nullBody = new Set([101, 103, 204, 205, 304]);

export async function relayResponse(input: string, init?: RequestInit): Promise<Response> {
	const reply = await relayFetch(input, {
		destination: 'empty',
		credentials: false,
		signal: init?.signal ?? undefined,
	});
	return new Response(nullBody.has(reply.status) ? null : reply.body, {
		status: reply.status,
		statusText: reply.statusText,
		headers: reply.headers,
	});
}
