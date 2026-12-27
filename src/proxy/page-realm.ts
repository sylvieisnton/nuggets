import type { ScramjetClient } from '@mercuryworkshop/scramjet';

export function realmFunction<Args extends unknown[], Result>(
	window: Window,
	argNames: readonly string[],
	body: string,
): (...args: Args) => Result {
	const FunctionConstructor = (window as unknown as { Function: FunctionConstructor }).Function;
	return new FunctionConstructor(...argNames, `"use strict";\n${body}`) as (
		...args: Args
	) => Result;
}

export function pageFunction<Args extends unknown[], Result>(
	client: ScramjetClient,
	argNames: readonly string[],
	body: string,
): (...args: Args) => Result {
	const pageWindow = new client.native.window(client.global);
	return realmFunction<Args, Result>(pageWindow as Window, argNames, body);
}
