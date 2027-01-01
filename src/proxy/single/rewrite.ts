import { parse, type Identifier, type Node, type Pattern, type Program } from 'acorn';
import { ancestor } from 'acorn-walk';

type Edit = { start: number; end: number; text: string };

export type ScriptOptions = {
	url: string;
	module?: boolean;
	resolve?: (specifier: string, base: string) => string | undefined;
};

export type RewrittenScript = { code: string; imports: string[] };

const globalNames: Readonly<Record<string, string>> = {
	location: '__nl',
	top: '__ntop',
	parent: '__nparent',
};
const globalObjects = new Set(['window', 'self', 'globalThis', 'document']);
const relevant = /\b(?:location|top|parent|import)\b/;

function parseProgram(source: string, module: boolean): Program | undefined {
	try {
		return parse(source, {
			ecmaVersion: 'latest',
			sourceType: module ? 'module' : 'script',
			allowHashBang: true,
			allowReturnOutsideFunction: !module,
			allowAwaitOutsideFunction: true,
		});
	} catch {
		return undefined;
	}
}

function bindingNames(pattern: Pattern | null | undefined, names: Set<string>): void {
	if (!pattern) return;
	if (pattern.type === 'Identifier') names.add(pattern.name);
	else if (pattern.type === 'ObjectPattern') {
		for (const property of pattern.properties) {
			bindingNames(
				property.type === 'RestElement' ? property.argument : property.value,
				names,
			);
		}
	} else if (pattern.type === 'ArrayPattern') {
		for (const element of pattern.elements) bindingNames(element, names);
	} else if (pattern.type === 'RestElement') bindingNames(pattern.argument, names);
	else if (pattern.type === 'AssignmentPattern') bindingNames(pattern.left, names);
}

function declaredNames(program: Program): Set<string> {
	const names = new Set<string>();
	const fn = (node: { id?: Pattern | null; params: Pattern[] }) => {
		bindingNames(node.id, names);
		for (const param of node.params) bindingNames(param, names);
	};
	ancestor(program, {
		VariableDeclarator: (node) => bindingNames(node.id, names),
		FunctionDeclaration: fn,
		FunctionExpression: fn,
		ArrowFunctionExpression: fn,
		ClassDeclaration: (node) => bindingNames(node.id, names),
		CatchClause: (node) => bindingNames(node.param, names),
		ImportDeclaration: (node) => {
			for (const specifier of node.specifiers) names.add(specifier.local.name);
		},
	});
	return names;
}

export function rewriteScript(source: string, options: ScriptOptions): RewrittenScript {
	const imports: string[] = [];
	if (!options.module && !relevant.test(source)) return { code: source, imports };
	const program = parseProgram(source, options.module === true);
	if (!program) return { code: source, imports };
	const declared = declaredNames(program);
	const edits: Edit[] = [];
	const replace = (node: Node, text: string) => {
		edits.push({ start: node.start, end: node.end, text });
	};
	const specifier = (node: Node & { value?: unknown }) => {
		if (typeof node.value !== 'string') return;
		const target = options.resolve?.(node.value, options.url);
		if (!target) return;
		imports.push(target);
		replace(node, JSON.stringify(target));
	};
	const identifier = (name: string) =>
		Object.hasOwn(globalNames, name) && !declared.has(name) ? globalNames[name] : undefined;

	ancestor(program, {
		ImportDeclaration: (node) => specifier(node.source),
		ExportAllDeclaration: (node) => specifier(node.source),
		ExportNamedDeclaration: (node) => {
			if (node.source) specifier(node.source);
		},
		ImportExpression: (node) => {
			edits.push({ start: node.start, end: node.source.start, text: '__nImport(' });
			edits.push({
				start: node.source.end,
				end: node.end,
				text: `,${JSON.stringify(options.url)})`,
			});
		},
		MetaProperty: (node) => {
			if (node.meta.name !== 'import') return;
			replace(node, `({url:${JSON.stringify(options.url)},env:void 0})`);
		},
		MemberExpression: (node) => {
			if (node.computed || node.property.type !== 'Identifier') return;
			const name = node.property.name;
			if (name === 'location') {
				if (node.object.type !== 'Super') replace(node.property, '__nloc');
				return;
			}
			if (
				(name === 'top' || name === 'parent') &&
				node.object.type === 'Identifier' &&
				globalObjects.has(node.object.name) &&
				!declared.has(node.object.name)
			) {
				replace(node.property, globalNames[name]);
			}
		},
		Identifier: (node, _state, ancestors) => {
			const target = identifier(node.name);
			if (!target) return;
			const parent = ancestors.at(-2);
			if (!parent) return;
			if (parent.type === 'MemberExpression') {
				const member = parent as import('acorn').MemberExpression;
				if (member.property === node && !member.computed) return;
			}
			if (parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') {
				const member = parent as import('acorn').PropertyDefinition;
				if (member.key === node && !member.computed) return;
			}
			if (parent.type === 'ExportSpecifier' || parent.type === 'ImportSpecifier') return;
			if (parent.type === 'Property') {
				const property = parent as import('acorn').Property;
				if (property.shorthand) {
					if (ancestors.at(-3)?.type === 'ObjectExpression') {
						replace(node, `${node.name}:${target}`);
					}
					return;
				}
				if (property.key === node && !property.computed) return;
			}
			replace(node, target);
		},
		...({
			VariablePattern: (node: Identifier, _state: unknown, ancestors: Node[]) => {
				const target = identifier(node.name);
				if (target && ancestors.at(-2)?.type === 'AssignmentExpression') {
					replace(node, target);
				}
			},
		} as object),
	});

	const unique = new Map(edits.map((edit) => [edit.start, edit]));
	let code = '';
	let cursor = 0;
	for (const edit of [...unique.values()].sort((a, b) => a.start - b.start)) {
		if (edit.start < cursor) continue;
		code += source.slice(cursor, edit.start) + edit.text;
		cursor = edit.end;
	}
	return { code: code + source.slice(cursor), imports };
}
