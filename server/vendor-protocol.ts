import { parse, type AnyNode, type Node } from 'acorn';
import { simple } from 'acorn-walk';
import { productionEngineNamespace as namespace } from '../src/shared/engine.ts';
import { generatedNames } from './route-map.ts';

const vendorNames = generatedNames(['brand', 'controller'], 'vendor-script');
const vendorBrand = vendorNames.get('brand')!;
const vendorController = vendorNames.get('controller')!;

export function namespaceVendorScript(source: string): string {
	return source
		.replaceAll('__scramjet_controller', `__${vendorController}`)
		.replaceAll('@mercuryworkshop/scramjet', vendorBrand)
		.replaceAll('Load scramjet before', `Load ${vendorBrand} before`)
		.replaceAll('scramjet.wasm.js', `${namespace}.wasm.js`)
		.replaceAll('scramjet-', `${namespace}-`)
		.replaceAll('$scramjet', `$${namespace}`)
		.replaceAll('"scramjet"', `"${namespace}"`)
		.replaceAll('SCRAMJET INTERCEPT', `${vendorBrand.toUpperCase()} INTERCEPT`)
		.replaceAll(/\bscramjet (?=client|module|interface|raw frames)/g, `${vendorBrand} `);
}

export function namespaceVendorWasm(wasm: Uint8Array): Buffer {
	const bytes = Buffer.from(wasm);
	const diagnostic = 'scramjet.codec.encode';
	const replacement = `${namespace}.codec.encode`;
	if (Buffer.byteLength(replacement) !== diagnostic.length) {
		throw new Error('The namespace must preserve WASM offsets and DOM prefix lengths.');
	}
	const offset = bytes.indexOf(diagnostic);
	if (offset !== -1) bytes.write(replacement, offset, 'ascii');
	return bytes;
}

const fields = new Set([
	'$scramjet$messagetype',
	'$scramjet$clientid',
	'$scramjet$origin',
	'$scramjet$target',
	'$scramjet$data',
	'$controller$init',
	'$controller$swrevive',
	'$controller$setCookie',
	'$sw$initRemoteTransport',
	'$sw$setCookieDone',
	'$type',
	'$method',
	'$args',
	'$token',
	'$data',
	'$error',
]);
const channels = new Set(['__scramjet_controller_channel', 'tabchannel-', 'transport']);
const calls = new Set(['ready', 'request', 'connect', 'initRemoteTransport', 'sendSetCookie']);
const rpcTags = new Set(['request', 'response']);
const messageTags = new Set(['window', 'worker']);
const socketTags = new Set(['data', 'close', 'success', 'failure']);

function key(node: AnyNode | null | undefined): string {
	if (node?.type === 'Identifier') return node.name;
	return node?.type === 'Literal' && typeof node.value === 'string' ? node.value : '';
}

export function vendorProtocol() {
	const names = generatedNames(
		[...new Set([...fields, ...channels, ...calls, ...rpcTags, ...messageTags, ...socketTags])],
		'vendor-protocol',
	);

	return (source: string): string => {
		const edits = new Map<number, { end: number; text: string }>();
		function rename(node: AnyNode | undefined, allowed: ReadonlySet<string>) {
			const name = key(node);
			if (!node || !allowed.has(name)) return;
			const alias = names.get(name)!;
			edits.set(node.start, {
				end: node.end,
				text: node.type === 'Literal' ? JSON.stringify(alias) : alias,
			});
		}
		function literal(node: AnyNode | undefined, allowed: ReadonlySet<string>) {
			if (node?.type === 'Literal') rename(node, allowed);
		}
		function tags(body: Node, allowed: ReadonlySet<string>) {
			simple(body, {
				BinaryExpression({ operator, left, right }) {
					if (operator !== '===' && operator !== '!==') return;
					literal(left, allowed);
					literal(right, allowed);
				},
				Property({ key: field, value }) {
					if (key(field) === 'type' || key(field) === 'result') literal(value, allowed);
				},
			});
		}
		function handlers(node: AnyNode | null | undefined) {
			if (node?.type !== 'ObjectExpression') return;
			for (const property of node.properties) {
				if (property.type !== 'Property') continue;
				rename(property.key, calls);
				if (key(property.key) === 'connect') tags(property.value, socketTags);
			}
		}

		simple(parse(source, { ecmaVersion: 'latest' }), {
			MemberExpression(node) {
				if (node.computed) literal(node.property, fields);
				else rename(node.property, fields);
			},
			Property(node) {
				if (node.computed) literal(node.key, fields);
				else rename(node.key, fields);
				if (key(node.key) === '$scramjet$messagetype') literal(node.value, messageTags);
				if (key(node.key) === '$type') literal(node.value, rpcTags);
			},
			BinaryExpression({ left, right }) {
				if (
					left.type === 'MemberExpression' &&
					key(left.property) === '$scramjet$messagetype'
				)
					literal(right, messageTags);
				if (
					right.type === 'MemberExpression' &&
					key(right.property) === '$scramjet$messagetype'
				)
					literal(left, messageTags);
			},
			PropertyDefinition(node) {
				if (key(node.key) === 'methods') handlers(node.value);
			},
			NewExpression({ callee, arguments: args }) {
				if (key(callee) === 'BroadcastChannel') literal(args[0], channels);
				const channel = args[1];
				if (
					(channel?.type === 'Literal' && channel.value === 'transport') ||
					(channel?.type === 'BinaryExpression' && key(channel.left) === 'tabchannel-')
				) {
					literal(channel.type === 'BinaryExpression' ? channel.left : channel, channels);
					handlers(args[0]);
				}
			},
			MethodDefinition(node) {
				if (key(node.key) === 'recieve') tags(node.value, rpcTags);
				if (key(node.key) === 'connect') tags(node.value, socketTags);
			},
			CallExpression({ callee, arguments: args }) {
				if (args.length === 2 && key(args[1]).startsWith('$scramjet$')) {
					literal(args[1], fields);
				}
				if (callee.type !== 'MemberExpression' || key(callee.property) !== 'call') return;
				const owner = callee.object;
				if (
					(owner.type === 'MemberExpression' && key(owner.property) === 'rpc') ||
					key(args[0]) === 'ready'
				)
					literal(args[0], calls);
			},
		});

		let output = '';
		let offset = 0;
		for (const [start, { end, text }] of [...edits].sort(([a], [b]) => a - b)) {
			output += source.slice(offset, start) + text;
			offset = end;
		}
		return output + source.slice(offset);
	};
}
