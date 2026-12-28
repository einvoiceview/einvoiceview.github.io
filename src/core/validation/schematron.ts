// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads a Schematron rule file into a form that can be evaluated. Schematron is how the rules
// of EN 16931, XRechnung and Peppol are published: patterns of rules, each rule with a context
// (which elements it applies to) and assertions (what has to hold there).
//
// The usual way to run Schematron is to compile it into an XSLT stylesheet. Browsers have no
// XSLT 2.0, and the one engine for it that runs there is not open source. So the file is read
// as data and its expressions are evaluated one by one (evaluate.ts).

import { engine } from './engine.ts'
import { KEY_NAMESPACE, KEY_PREFIX, readKeys, registerKeys, useKeys, type KeyDefinition } from './keys.ts'
import {
	keepDocument,
	LOOKUP_NAMESPACE,
	LOOKUP_PREFIX,
	registerLookups,
	registerWrittenLists,
	useGivenDocuments,
	useWrittenLists,
	writtenList,
} from './lookups.ts'
import { EXACT_NAMESPACE, EXACT_PREFIX, registerHelpers, repairDecimals, repairNumbers } from './repairs.ts'
import {
	evaluateRootPathsOnce,
	joinNameUnions,
	ONCE_NAMESPACE,
	ONCE_PREFIX,
	registerOnce,
	shortenDescendantSteps,
	type OncePaths,
} from './shortcuts.ts'

const SCHEMATRON = 'http://purl.oclc.org/dsdl/schematron'
const XSLT = 'http://www.w3.org/1999/XSL/Transform'

export type Severity = 'fatal' | 'warning' | 'information'

export interface Variable {
	name: string
	value: string
}

/** A piece of a message: text, or a value to be read from the document at the failing element. */
export type MessagePart = string | { select: string } | { name: true }

export interface Check {
	id: string
	severity: Severity
	test: string
	/** True for a report: it is raised when the test holds. An assertion is raised when it does not. */
	report: boolean
	message: MessagePart[]
}

export interface Rule {
	/**
	 * The rule's context as selections of nodes from the document, one for each alternative the
	 * context names. Together they select the nodes the rule applies to.
	 */
	selections: string[]
	variables: Variable[]
	checks: Check[]
}

export interface Pattern {
	id: string
	rules: Rule[]
}

export interface CompiledRules {
	id: string
	namespaces: Record<string, string>
	patterns: Pattern[]
	/** Variables of the schema and of every pattern, in the order they are declared. */
	globals: Map<string, Variable>
	/** The helper function modules a rule's expression may call, by prefix. */
	moduleImports: Record<string, string>
	checkCount: number
	/** Expressions ready for the engine, by their text. Filled as rules are evaluated. */
	prepared: Map<string, string | Element>
	/** The paths that are evaluated once per document (shortcuts.ts). Filled along with `prepared`. */
	once: OncePaths
	/** The keys the rule file declares (keys.ts): which nodes each indexes, and by which value. */
	keys: { selections: string[]; use: string }[]
}

function elementChildren(parent: Element): Element[] {
	return Array.from(parent.childNodes).filter((node): node is Element => node.nodeType === 1)
}

function schematronChildren(parent: Element, name: string): Element[] {
	return elementChildren(parent).filter((node) => node.namespaceURI === SCHEMATRON && node.localName === name)
}

/**
 * A rule's context is an XSLT match pattern, which says what a node has to look like. Turned
 * into selections from the document: every branch of a union that does not start at the root
 * can match anywhere. The branches stay apart, because the engine takes long to put the nodes
 * of a union into document order, and the caller can do without (evaluate.ts).
 */
export function contextToSelections(pattern: string): string[] {
	const branches: string[] = []
	let depth = 0
	let quote: string | null = null
	let current = ''
	for (const character of pattern) {
		if (quote !== null) {
			if (character === quote) quote = null
		} else if (character === '"' || character === "'") quote = character
		else if (character === '[' || character === '(') depth++
		else if (character === ']' || character === ')') depth--
		else if (character === '|' && depth === 0) {
			branches.push(current)
			current = ''
			continue
		}
		current += character
	}
	branches.push(current)
	return branches.map((branch) => branch.trim()).map((branch) => (branch.startsWith('/') ? branch : `//${branch}`))
}

/**
 * The helper functions of a rule set are written in XSLT. The part of XSLT they use (parameters,
 * variables, a final sequence, choose) says the same as an XQuery function, which the engine
 * runs. Anything else is refused, so that a new construct in a rule update is noticed.
 */
function functionBody(nodes: Element[], inline: (expression: string) => string): string {
	const bindings: string[] = []
	let result = '()'
	for (const node of nodes) {
		if (node.namespaceURI !== XSLT) throw new Error(`Unexpected element ${node.nodeName} in a helper function`)
		if (node.localName === 'param') continue
		if (node.localName === 'variable') {
			const select = node.getAttribute('select')
			const nested = elementChildren(node)
			const value =
				select !== null
					? inline(select)
					: nested.length > 0
						? functionBody(nested, inline)
						: `'${(node.textContent ?? '').replaceAll("'", "''")}'`
			bindings.push(`let $${node.getAttribute('name')} := (${value})`)
		} else if (node.localName === 'sequence' || node.localName === 'value-of') {
			result = `(${inline(node.getAttribute('select') ?? '()')})`
		} else if (node.localName === 'choose') {
			const branches = elementChildren(node)
			const otherwise = branches.find((branch) => branch.localName === 'otherwise')
			result =
				branches
					.filter((branch) => branch.localName === 'when')
					.map(
						(branch) =>
							`if (${inline(branch.getAttribute('test') ?? 'false()')}) ` +
							`then (${functionBody(elementChildren(branch), inline)}) else `,
					)
					.join('') + `(${otherwise ? functionBody(elementChildren(otherwise), inline) : '()'})`
		} else {
			throw new Error(`The XSLT instruction ${node.localName} in a helper function is not supported`)
		}
	}
	return bindings.length > 0 ? `${bindings.join(' ')} return ${result}` : result
}

function message(check: Element, expression: (text: string) => string): MessagePart[] {
	const parts: MessagePart[] = []
	for (const node of Array.from(check.childNodes)) {
		if (node.nodeType === 3 || node.nodeType === 4) {
			parts.push(node.textContent ?? '')
		} else if (node.nodeType === 1) {
			const element = node as Element
			if (element.localName === 'value-of') parts.push({ select: expression(element.getAttribute('select') ?? '') })
			else if (element.localName === 'name') parts.push({ name: true })
			else parts.push(element.textContent ?? '')
		}
	}
	return parts
}

const registeredModules = new Set<string>()

/**
 * @param id        Names the rule set. Its helper functions get a namespace of their own under it,
 *                  so that two rule sets with functions of the same name do not collide.
 * @param text      The Schematron file.
 * @param includes  The files it includes, by the address the include gives.
 * @param documents The files its rules look values up in, by the address the rules give (lookups.ts).
 */
export function compileRules(id: string, text: string, includes: Record<string, string> = {}, documents: Record<string, string> = {}): CompiledRules {
	registerHelpers()
	registerOnce()
	registerLookups()
	registerKeys()
	registerWrittenLists()
	for (const [address, content] of Object.entries(documents)) keepDocument(id, address, content)
	let declaredKeys: KeyDefinition[] = []
	// the code lists the rule file writes out into variables, by the name of the variable (lookups.ts)
	const lists = new Map<string, string>()
	// An expression of a rule as it is kept: with its lookups in other files, in lists that are
	// written out and in keys, and its numbers repaired.
	const expression = (written: string): string => {
		const looked = useWrittenLists(useGivenDocuments(written, id, (address) => Object.hasOwn(documents, address)), id, lists)
		return repairNumbers(useKeys(looked, declaredKeys, id))
	}
	const schema = new DOMParser().parseFromString(text, 'application/xml')
	if (schema.documentElement.namespaceURI !== SCHEMATRON) throw new Error(`Rule set ${id} is not a Schematron file`)

	// an included file takes the place of the include element
	for (const include of Array.from(schema.getElementsByTagNameNS(SCHEMATRON, 'include'))) {
		const href = include.getAttribute('href') ?? ''
		const included = includes[href]
		if (included === undefined) throw new Error(`Rule set ${id} includes ${href}, which was not given`)
		const fragment = new DOMParser().parseFromString(included, 'application/xml')
		include.parentNode!.replaceChild(schema.importNode(fragment.documentElement, true), include)
	}

	const namespaces: Record<string, string> = {
		xs: 'http://www.w3.org/2001/XMLSchema',
		fn: 'http://www.w3.org/2005/xpath-functions',
		[EXACT_PREFIX]: EXACT_NAMESPACE,
		[ONCE_PREFIX]: ONCE_NAMESPACE,
		[LOOKUP_PREFIX]: LOOKUP_NAMESPACE,
		[KEY_PREFIX]: KEY_NAMESPACE,
	}
	declaredKeys = readKeys(schema)
	// A variable of the schema or of a pattern counts as a list when its value is a list written
	// out and no other variable has its name: a rule may set its own under the same name.
	const names = new Map<string, Set<string>>()
	for (const variable of Array.from(schema.getElementsByTagNameNS(SCHEMATRON, 'let'))) {
		const name = variable.getAttribute('name') ?? ''
		const inRule = (variable.parentNode as Element | null)?.localName === 'rule'
		const values = names.get(name) ?? new Set()
		values.add(inRule ? 'a variable of a rule' : (variable.getAttribute('value') ?? ''))
		names.set(name, values)
	}
	for (const [name, values] of names) {
		const list = values.size === 1 ? writtenList([...values][0]!) : null
		if (list !== null) lists.set(name, list)
	}
	for (const declaration of Array.from(schema.getElementsByTagNameNS(SCHEMATRON, 'ns'))) {
		namespaces[declaration.getAttribute('prefix') ?? ''] = declaration.getAttribute('uri') ?? ''
	}

	const variables = (parent: Element): Variable[] =>
		schematronChildren(parent, 'let').map((variable) => ({
			name: variable.getAttribute('name') ?? '',
			value: expression(variable.getAttribute('value') ?? ''),
		}))

	const patternElements = Array.from(schema.getElementsByTagNameNS(SCHEMATRON, 'pattern'))
	// The rule sets use the variables of the schema and of every pattern as global ones, which is
	// what the XSLT implementation of Schematron makes of them.
	const globals = new Map<string, Variable>()
	for (const variable of [...variables(schema.documentElement), ...patternElements.flatMap(variables)]) {
		globals.set(variable.name, variable)
	}

	// Helper functions: one XQuery module per prefix. A function cannot see the rule set's
	// variables, so the constants it uses are written into it.
	const inline = (expression: string): string =>
		expression.replace(/\$([A-Za-z_][\w.-]*)/g, (whole, name: string) => {
			const global = globals.get(name)
			return global ? `(${inline(global.value)})` : whole
		})
	const functions = new Map<string, string[]>()
	for (const definition of Array.from(schema.getElementsByTagNameNS(XSLT, 'function'))) {
		const [prefix = '', local = ''] = (definition.getAttribute('name') ?? '').split(':')
		const parameters = elementChildren(definition)
			.filter((node) => node.localName === 'param')
			.map((parameter) => {
				const type = parameter.getAttribute('as')
				return `$${parameter.getAttribute('name')}${type ? ` as ${type}` : ''}`
			})
		const returns = definition.getAttribute('as')
		const body = repairNumbers(functionBody(elementChildren(definition), inline))
		const declaration =
			`declare %public function ${prefix}:${local}(${parameters.join(', ')})` +
			`${returns ? ` as ${returns}` : ''} { ${body} };`
		functions.set(prefix, [...(functions.get(prefix) ?? []), declaration])
	}
	const moduleImports: Record<string, string> = {}
	for (const prefix of functions.keys()) {
		namespaces[prefix] = `${namespaces[prefix] ?? prefix}#${id}`
		moduleImports[prefix] = namespaces[prefix]
	}
	for (const [prefix, declarations] of functions) {
		const uri = namespaces[prefix]!
		if (registeredModules.has(uri)) continue
		registeredModules.add(uri)
		const others = [...functions.keys()]
			.filter((other) => other !== prefix)
			.map((other) => `import module namespace ${other} = "${namespaces[other]}";`)
		// A function may look into the document ("$cat/cbc:ID"), so it needs the prefixes the rule
		// file declares. "xs" and "fn" a module knows by itself; the others' own are imported.
		const declared = Object.entries(namespaces)
			.filter(([name]) => name !== '' && name !== 'xs' && name !== 'fn' && !functions.has(name))
			.map(([name, namespace]) => `declare namespace ${name} = "${namespace}";`)
		engine.registerXQueryModule([`module namespace ${prefix} = "${uri}";`, ...others, ...declared, ...declarations].join('\n'))
	}

	let checkCount = 0
	const patterns: Pattern[] = patternElements.map((pattern) => ({
		id: pattern.getAttribute('id') ?? '',
		rules: schematronChildren(pattern, 'rule').map((rule) => ({
			selections: contextToSelections(rule.getAttribute('context') ?? '').map(expression),
			variables: variables(rule),
			checks: [...schematronChildren(rule, 'assert'), ...schematronChildren(rule, 'report')].map((check) => {
				checkCount++
				const flag = check.getAttribute('flag')
				return {
					id: check.getAttribute('id') ?? '',
					severity: flag === 'warning' || flag === 'information' ? flag : 'fatal',
					test: expression(check.getAttribute('test') ?? ''),
					report: check.localName === 'report',
					message: message(check, expression),
				}
			}),
		})),
	}))

	const keys = declaredKeys.map((key) => ({ selections: contextToSelections(key.match).map(expression), use: expression(key.use) }))
	return { id, namespaces, patterns, globals, moduleImports, checkCount, prepared: new Map(), once: { trees: [], keys: new Map() }, keys }
}

/**
 * Schematron variables become a "let" chain in front of an expression: only those it uses,
 * directly or through another variable. Global variables are computed from the document, those
 * of a rule from the rule's element.
 */
export function withVariables(expression: string, rules: CompiledRules, ruleVariables: Variable[]): string {
	const local = new Map(ruleVariables.map((variable) => [variable.name, variable]))
	const needed = new Set<string>()
	const visit = (text: string): void => {
		for (const match of text.matchAll(/\$([A-Za-z_][\w.-]*)/g)) {
			const name = match[1]!
			const variable = local.get(name) ?? rules.globals.get(name)
			if (variable && !needed.has(name)) {
				needed.add(name)
				visit(variable.value)
			}
		}
	}
	visit(expression)
	if (needed.size === 0) return expression
	const bindings = [
		...[...rules.globals.values()]
			.filter((variable) => needed.has(variable.name) && !local.has(variable.name))
			.map((variable) => `$${variable.name} := root(.)!(${variable.value})`),
		...ruleVariables
			.filter((variable) => needed.has(variable.name))
			.map((variable) => `$${variable.name} := (${variable.value})`),
	]
	return `let ${bindings.join(', ')} return (${expression})`
}

/**
 * An expression of a rule as the engine takes it: with its variables, the decimal repair and the
 * shortcuts for unions of names and for "//".
 *
 * @param once  Whether the paths from the root of the document are taken out, to be evaluated
 *              once per document. Such an expression can only be evaluated with what keeps their
 *              results (evaluate.ts). Without, the expression stands for itself.
 */
export function prepare(expression: string, rules: CompiledRules, ruleVariables: Variable[], once = false): string | Element {
	const complete = withVariables(expression, rules, ruleVariables)
	const key = `${once ? 'once' : 'whole'} ${complete}`
	let ready = rules.prepared.get(key)
	if (ready === undefined) {
		ready = repairDecimals(complete)
		if (typeof ready !== 'string') {
			joinNameUnions(ready)
			shortenDescendantSteps(ready)
			if (once) evaluateRootPathsOnce(ready, rules.once)
		}
		rules.prepared.set(key, ready)
	}
	return ready
}
