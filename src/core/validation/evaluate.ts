// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Checks a document against a compiled rule set and says what failed, where, and what could
// not be checked.

import { createDomFacade } from './dom-facade.ts'
import { engine, LANGUAGE } from './engine.ts'
import { prepare, type CompiledRules, type MessagePart, type Rule, type Severity } from './schematron.ts'
import type { KeyContext } from './keys.ts'
import type { OnceContext } from './shortcuts.ts'

export interface Finding {
	ruleSet: string
	/** The identifier of the rule, such as "BR-02". */
	id: string
	severity: Severity
	/**
	 * The severity the rule file gives the rule, where the validator configuration for the kind
	 * of document sets another one (levels.ts). Absent where the two are the same.
	 */
	publishedSeverity?: Severity
	/** The rule's own text. */
	message: string
	/** Where in the document the rule failed, as a path of element names. */
	location: string
}

/**
 * A rule that raised an error instead of an answer. The rules are written for documents that
 * are valid against the XML schema; on one that is not (an element twice, text where a number
 * belongs) an expression can fail. That rule is skipped, the others still count.
 */
export interface Unevaluated {
	ruleSet: string
	id: string
	location: string
	reason: string
}

export interface RuleSetResult {
	findings: Finding[]
	unevaluated: Unevaluated[]
}

/**
 * Lets whoever started a check call it off: a check of a long document runs for seconds, and
 * the document may be closed meanwhile. Set `cancelled` and the check stops at its next pause.
 */
export interface Cancellation {
	cancelled: boolean
}

/** What a check that was called off ends with. */
export class Cancelled extends Error {
	constructor() {
		super('The check was called off')
	}
}

const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** Evaluating can take a second or more. This long it runs before it lets the page breathe. */
const SLICE_MILLISECONDS = 40

/**
 * Describes where a node is: a path of element names, with the position where a name occurs more
 * than once. The returned function remembers what it worked out about a parent's children, so
 * that naming every line of a long invoice does not count the lines anew each time. It is for
 * one document that does not change meanwhile.
 */
export function createLocator(): (node: Node) => string {
	const stepsByParent = new Map<Node, Map<Node, string>>()

	const step = (element: Element): string => {
		const parent = element.parentNode
		if (!parent) return element.tagName
		let steps = stepsByParent.get(parent)
		if (!steps) {
			steps = new Map()
			const twins = new Map<string, number>()
			for (let child = parent.firstChild; child; child = child.nextSibling) {
				if (child.nodeType !== 1) continue
				const name = (child as Element).tagName
				twins.set(name, (twins.get(name) ?? 0) + 1)
			}
			const seen = new Map<string, number>()
			for (let child = parent.firstChild; child; child = child.nextSibling) {
				if (child.nodeType !== 1) continue
				const name = (child as Element).tagName
				const position = (seen.get(name) ?? 0) + 1
				seen.set(name, position)
				steps.set(child, twins.get(name)! > 1 ? `${name}[${position}]` : name)
			}
			stepsByParent.set(parent, steps)
		}
		return steps.get(element) ?? element.tagName
	}

	const locate = (node: Node): string => {
		if (node.nodeType === 9) return '/'
		if (node.nodeType === 2) {
			const attribute = node as Attr
			return `${attribute.ownerElement ? locate(attribute.ownerElement) : ''}/@${attribute.name}`
		}
		const steps: string[] = []
		for (let current: Node | null = node; current && current.nodeType === 1; current = current.parentNode) {
			steps.unshift(step(current as Element))
		}
		return `/${steps.join('/')}`
	}
	return locate
}

/** A path of element names to a node, with the position where a name occurs more than once. */
export function describeLocation(node: Node): string {
	return createLocator()(node)
}

/** The place of every element and attribute of a document in document order. */
function documentOrder(document: Document): Map<Node, number> {
	const order = new Map<Node, number>()
	let node: Node | null = document.documentElement
	while (node) {
		if (node.nodeType === 1) {
			order.set(node, order.size)
			const attributes = (node as Element).attributes
			for (let index = 0; index < attributes.length; index++) order.set(attributes[index]!, order.size)
		}
		if (node.firstChild) {
			node = node.firstChild
		} else {
			while (node && !node.nextSibling) node = node.parentNode
			node = node ? node.nextSibling : null
		}
	}
	return order
}

function reason(error: unknown): string {
	const text = error instanceof Error ? error.message : String(error)
	const [first = '', second = ''] = text.split('\n')
	// the engine names a helper of its own on one line and what that helper said on the next
	return (first.trimEnd().endsWith(':') ? `${first.trim()} ${second.trim()}` : first).slice(0, 200)
}

export async function validate(rules: CompiledRules, document: Document, cancellation?: Cancellation): Promise<RuleSetResult> {
	const pause = async (): Promise<void> => {
		await breathe()
		if (cancellation?.cancelled) throw new Cancelled()
	}
	const findings: Finding[] = []
	const unevaluated: Unevaluated[] = []
	const facade = createDomFacade()
	const locate = createLocator()
	let order: Map<Node, number> | null = null
	let sliceStart = performance.now()

	// The nodes that the selections of a rule or of a key find, in document order. The engine gives
	// the nodes of each selection in that order; where more than one finds something, the order
	// across them is restored here, with one pass over the document instead of the engine's
	// pairwise comparisons.
	const inOrder = (found: Node[][]): Node[] => {
		const filled = found.filter((nodes) => nodes.length > 0)
		if (filled.length <= 1) return filled[0] ?? []
		order ??= documentOrder(document)
		const places = order
		const place = (node: Node): number => places.get(node) ?? Number.MAX_SAFE_INTEGER
		return [...new Set(filled.flat())].sort((a, b) => place(a) - place(b))
	}
	const selectAll = (selections: string[]): Node[] =>
		inOrder(selections.map((selection) => engine.evaluateXPathToNodes<Node>(prepare(selection, rules, []), document, facade, null, settings)))

	// The paths from the root of the document that the expressions share (shortcuts.ts): each is
	// evaluated when an expression first asks for it, and its nodes are kept for this document.
	// The same for the keys of the rule file (keys.ts): the index of a key is built when a rule
	// first asks for it.
	const kept = new Map<number, Node[]>()
	const failed = new Map<number, unknown>()
	const indexes = new Map<number, Map<string, Node[]>>()
	let onceFailed = false
	const context: OnceContext & KeyContext = {
		key(number, values) {
			let index = indexes.get(number)
			if (!index) {
				const definition = rules.keys[number]
				if (!definition) throw new Error(`The rule set ${rules.id} has no key with the number ${number}`)
				const built = new Map<string, Node[]>()
				const use = prepare(definition.use, rules, [])
				for (const node of selectAll(definition.selections)) {
					// a node stands once under each of its values
					for (const value of new Set(engine.evaluateXPathToStrings(use, node, facade, null, settings))) {
						const nodes = built.get(value)
						if (nodes) nodes.push(node)
						else built.set(value, [node])
					}
				}
				indexes.set(number, built)
				index = built
			}
			const entries = index
			return inOrder(values.map((value) => entries.get(value) ?? []))
		},
		once(key) {
			let nodes = kept.get(key)
			if (nodes) return nodes
			if (!failed.has(key)) {
				try {
					nodes = Object.freeze(engine.evaluateXPathToNodes<Node>(rules.once.trees[key]!, document, facade, null, settings)) as Node[]
					kept.set(key, nodes)
					return nodes
				} catch (error) {
					failed.set(key, error)
				}
			}
			onceFailed = true
			throw failed.get(key)
		},
	}
	const settings = {
		namespaceResolver: (prefix: string) => rules.namespaces[prefix] ?? null,
		language: LANGUAGE,
		moduleImports: rules.moduleImports,
		currentContext: context,
	}

	// Evaluates an expression of a rule at a node. First in the form that shares the paths from the
	// root. A path taken out of an expression is evaluated to its end, where the engine inside the
	// expression might have stopped at the first node it needed. On a document that breaks the
	// schema, the end can hold a value that raises an error which the expression as written never
	// meets. So when such a path fails, the expression is evaluated again as it was written, and
	// that answer or that error counts.
	const evaluate = <Result>(
		run: (expression: string | Element) => Result,
		shared: string | Element,
		asWritten: () => string | Element,
	): Result => {
		onceFailed = false
		try {
			return run(shared)
		} catch (error) {
			if (!onceFailed) throw error
			return run(asWritten())
		}
	}

	const text = (parts: MessagePart[], rule: Rule, node: Node): string =>
		parts
			.map((part) => {
				if (typeof part === 'string') return part
				if ('name' in part) return node.nodeName
				try {
					return evaluate(
						(expression) => engine.evaluateXPathToString(expression, node, facade, null, settings),
						prepare(part.select, rules, rule.variables, true),
						() => prepare(part.select, rules, rule.variables),
					)
				} catch {
					return ''
				}
			})
			.join('')
			.replace(/\s+/g, ' ')
			.trim()

	for (const pattern of rules.patterns) {
		// Within a pattern, a node is checked by the first rule whose context it matches.
		const taken = new Set<Node>()
		for (const rule of pattern.rules) {
			let nodes: Node[]
			try {
				nodes = selectAll(rule.selections)
			} catch (error) {
				for (const check of rule.checks) {
					unevaluated.push({ ruleSet: rules.id, id: check.id, location: '/', reason: reason(error) })
				}
				continue
			}
			const tests = rule.checks.map((check) => prepare(check.test, rules, rule.variables, true))
			for (const node of nodes) {
				if (taken.has(node)) continue
				taken.add(node)
				for (const [index, check] of rule.checks.entries()) {
					try {
						const holds = evaluate(
							(expression) => engine.evaluateXPathToBoolean(expression, node, facade, null, settings),
							tests[index]!,
							() => prepare(check.test, rules, rule.variables),
						)
						if (holds === check.report) {
							findings.push({
								ruleSet: rules.id,
								id: check.id,
								severity: check.severity,
								message: text(check.message, rule, node),
								location: locate(node),
							})
						}
					} catch (error) {
						unevaluated.push({ ruleSet: rules.id, id: check.id, location: locate(node), reason: reason(error) })
					}
				}
				// inside the loop over the nodes: a rule about lines has as many nodes as the invoice has lines
				if (performance.now() - sliceStart > SLICE_MILLISECONDS) {
					await pause()
					sliceStart = performance.now()
				}
			}
			if (performance.now() - sliceStart > SLICE_MILLISECONDS) {
				await pause()
				sliceStart = performance.now()
			}
		}
	}
	return { findings, unevaluated }
}
