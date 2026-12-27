// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Rewrites that change how fast an expression is evaluated and nothing about its result. There
// are three, for the three things that made the check of an invoice with a thousand lines take
// minutes: unions of element names (here), "//" and paths from the root of the document (both
// further down). The reference tool (tools/reference.ts) is what shows that the results stay
// the same.
//
// The rules of EN 16931 for UBL are written for invoice and credit note at once. Where the two
// differ in an element name they say "(cac:InvoiceLine | cac:CreditNoteLine)", some 150 times in
// rules about the document as a whole. The engine evaluates such a union by collecting both
// sides and sorting the result into document order, which costs it more than linear time in the
// number of lines. The same nodes are selected by one step, "child::*[self::cac:InvoiceLine or
// self::cac:CreditNoteLine]", whose result is in document order as it comes.

import { engine, LANGUAGE } from './engine.ts'

const XQUERYX = 'http://www.w3.org/2005/XQueryX'

function elementChildren(element: Element): Element[] {
	return Array.from(element.childNodes).filter((node): node is Element => node.nodeType === 1)
}

/** The name a path selects when the path is one child step by name and nothing else. */
function childName(path: Element): string | null {
	if (path.localName !== 'pathExpr') return null
	const steps = elementChildren(path)
	if (steps.length !== 1 || steps[0]!.localName !== 'stepExpr') return null
	const parts = elementChildren(steps[0]!)
	if (parts.length !== 2) return null
	const [axis, test] = parts as [Element, Element]
	if (axis.localName !== 'xpathAxis' || axis.textContent !== 'child') return null
	if (test.localName !== 'nameTest' || test.hasAttributeNS(XQUERYX, 'URI')) return null
	const prefix = test.getAttributeNS(XQUERYX, 'prefix')
	const local = test.textContent ?? ''
	const plain = /^[A-Za-z_][A-Za-z0-9_.-]*$/
	if (!plain.test(local) || (prefix && !plain.test(prefix))) return null
	return prefix ? `${prefix}:${local}` : local
}

/** The names a union selects when every side is one child step by name, or null. */
function unionNames(union: Element): string[] | null {
	const names: string[] = []
	for (const operand of elementChildren(union)) {
		const inner = elementChildren(operand)
		if (inner.length !== 1) return null
		const side = inner[0]!
		if (side.localName === 'unionOp') {
			const nested = unionNames(side)
			if (nested === null) return null
			names.push(...nested)
		} else {
			const name = childName(side)
			if (name === null) return null
			names.push(name)
		}
	}
	return names.length >= 2 ? names : null
}

/**
 * Where a path stands in brackets as a step of another path, "a/(child::*[...])[p]/b", and is
 * itself one step, the brackets go: "a/child::*[...][p]/b". The step keeps its predicates and
 * gets those of the brackets after them, which is the order they apply in either way.
 */
function unwrapStep(path: Element): void {
	const sequence = path.parentNode as Element | null
	const filter = sequence?.parentNode as Element | null
	const outer = filter?.parentNode as Element | null
	if (!sequence || !filter || !outer) return
	if (sequence.localName !== 'sequenceExpr' || filter.localName !== 'filterExpr' || outer.localName !== 'stepExpr') return
	if (elementChildren(sequence).length !== 1 || elementChildren(filter).length !== 1) return
	const outerParts = elementChildren(outer)
	const outerPredicates = outerParts[1]
	if (outerParts.length > 2 || (outerPredicates && outerPredicates.localName !== 'predicates')) return
	const steps = elementChildren(path)
	if (steps.length !== 1 || steps[0]!.localName !== 'stepExpr') return
	const inner = steps[0]!
	const innerPredicates = elementChildren(inner).find((part) => part.localName === 'predicates')
	if (innerPredicates && outerPredicates) {
		for (const predicate of elementChildren(outerPredicates)) innerPredicates.appendChild(predicate)
	} else if (outerPredicates) {
		inner.appendChild(outerPredicates)
	}
	outer.parentNode!.replaceChild(inner, outer)
}

/**
 * Replaces every union of child elements by name with the one step that selects the same nodes.
 * Works on the syntax tree of an expression, in place. Unions of anything else stay as they are.
 */
export function joinNameUnions(tree: Element): void {
	const factory = tree.ownerDocument
	for (const union of Array.from(tree.getElementsByTagNameNS(XQUERYX, 'unionOp'))) {
		// a union inside one that was replaced is gone with it
		if (!tree.contains(union) || !union.parentNode) continue
		const names = unionNames(union)
		if (names === null) continue
		const step = `child::*[${names.map((name) => `self::${name}`).join(' or ')}]`
		const parsed = engine.parseScript(step, { language: LANGUAGE }, factory) as unknown as Element
		const replacement = parsed.getElementsByTagNameNS(XQUERYX, 'pathExpr')[0]
		if (!replacement) continue
		union.parentNode.replaceChild(replacement, union)
		unwrapStep(replacement)
	}
}

// "//name" stands for two steps: every node of the document, then its children of that name.
// The engine takes them literally and sets up the second step anew for each node, text included,
// which makes one "//" cost as much as some hundred other steps. "descendant::name" selects the
// same nodes in one walk, as long as no predicate of the step counts positions: "//a[1]" is the
// first a of each parent, "descendant::a[1]" the first of all.

const TRUTH_OPERATORS = new Set([
	'andOp',
	'orOp',
	'equalOp',
	'notEqualOp',
	'lessThanOp',
	'lessThanOrEqualOp',
	'greaterThanOp',
	'greaterThanOrEqualOp',
	'eqOp',
	'neOp',
	'ltOp',
	'leOp',
	'gtOp',
	'geOp',
	'quantifiedExpr',
])

const TRUTH_FUNCTIONS = new Set(['not', 'exists', 'empty', 'boolean', 'contains', 'starts-with', 'ends-with', 'matches', 'true', 'false'])

function functionName(call: Element): { prefix: string; local: string } | null {
	const name = elementChildren(call).find((part) => part.localName === 'functionName')
	return name ? { prefix: name.getAttributeNS(XQUERYX, 'prefix') ?? '', local: name.textContent ?? '' } : null
}

/**
 * Whether a predicate can only say yes or no about a node, whatever the node's position among
 * the others. True only where the shape of the expression shows it; in doubt it is false.
 */
function isPositionFree(predicate: Element): boolean {
	const calls = [predicate, ...Array.from(predicate.getElementsByTagNameNS(XQUERYX, 'functionCallExpr'))]
	for (const call of calls) {
		if (call.localName !== 'functionCallExpr') continue
		const name = functionName(call)
		if (!name || name.local === 'position' || name.local === 'last') return false
	}
	if (TRUTH_OPERATORS.has(predicate.localName)) return true
	if (predicate.localName === 'functionCallExpr') {
		const name = functionName(predicate)
		return !!name && (name.prefix === '' || name.prefix === 'fn') && TRUTH_FUNCTIONS.has(name.local)
	}
	if (predicate.localName === 'pathExpr') {
		// a path that ends in a step along an axis gives nodes, which count as yes when there are any
		const last = elementChildren(predicate).at(-1)
		return !!last && last.localName === 'stepExpr' && elementChildren(last)[0]?.localName === 'xpathAxis'
	}
	return false
}

function isEveryNodeStep(step: Element): boolean {
	const parts = elementChildren(step)
	return (
		step.localName === 'stepExpr' &&
		parts.length === 2 &&
		parts[0]!.localName === 'xpathAxis' &&
		parts[0]!.textContent === 'descendant-or-self' &&
		parts[1]!.localName === 'anyKindTest'
	)
}

function isAttributeStep(step: Element): boolean {
	const axis = elementChildren(step)[0]
	return step.localName === 'stepExpr' && axis?.localName === 'xpathAxis' && axis.textContent === 'attribute'
}

function isChildElementStep(step: Element): boolean {
	const [axis, test, predicates, ...more] = elementChildren(step)
	if (step.localName !== 'stepExpr' || !axis || !test || more.length > 0) return false
	if (axis.localName !== 'xpathAxis' || axis.textContent !== 'child') return false
	if (test.localName !== 'nameTest' && test.localName !== 'Wildcard') return false
	if (!predicates) return true
	return predicates.localName === 'predicates' && elementChildren(predicates).every(isPositionFree)
}

/**
 * Turns "//step" into "descendant::step" wherever the two select the same nodes, and "//@name"
 * into a walk over the elements only, which are the only nodes that have attributes. Works on
 * the syntax tree of an expression, in place.
 */
export function shortenDescendantSteps(tree: Element): void {
	for (const path of Array.from(tree.getElementsByTagNameNS(XQUERYX, 'pathExpr'))) {
		const steps = elementChildren(path)
		for (let index = 0; index + 1 < steps.length; index++) {
			const everyNode = steps[index]!
			const step = steps[index + 1]!
			if (!isEveryNodeStep(everyNode)) continue
			if (isChildElementStep(step)) {
				path.removeChild(everyNode)
				elementChildren(step)[0]!.textContent = 'descendant'
			} else if (isAttributeStep(step)) {
				const anyNode = elementChildren(everyNode)[1]!
				everyNode.replaceChild(tree.ownerDocument.createElementNS(XQUERYX, 'xqx:Wildcard'), anyNode)
			}
		}
	}
}

// A path that starts at the root of the document, "/rsm:CrossIndustryInvoice/.../ram:BilledQuantity"
// or "//cac:TaxCategory[...]", selects the same nodes wherever in the document a rule stands. The
// engine works it out again each time: in a rule about lines once per line, over all lines, which
// is the number of lines squared. And the rules repeat such paths word for word, several times in
// one test and from test to test.
//
// So a path of that kind is taken out of the expression and evaluated once per document, at the
// moment an expression first asks for it. In its place stands a call that fetches the result.

export const ONCE_NAMESPACE = 'urn:einvoiceview:once'
export const ONCE_PREFIX = 'eivonce'

/** What a check of one document keeps for the paths that are evaluated once. */
export interface OnceContext {
	/** The nodes the path with this number selects in the document that is being checked. */
	once(key: number): Node[]
}

let registered = false

/** Makes the call that fetches such a result known to the engine. Safe to call more than once. */
export function registerOnce(): void {
	if (registered) return
	registered = true
	engine.registerCustomXPathFunction(
		{ namespaceURI: ONCE_NAMESPACE, localName: 'nodes' },
		['xs:integer'],
		'node()*',
		(context: { currentContext: unknown }, key: number) => (context.currentContext as OnceContext).once(key) as never,
	)
}

function qualifiedName(name: Element | undefined): string {
	return name ? `${name.getAttributeNS(XQUERYX, 'prefix') ?? ''}:${name.textContent ?? ''}` : ''
}

/**
 * Whether a path starts at the root, gives nodes, and uses no variable from outside itself.
 * Then its result depends on the document alone. A path that gives values is left out: handing
 * values through the call would lose what type they have.
 */
function dependsOnDocumentOnly(path: Element): boolean {
	const parts = elementChildren(path)
	const last = parts.at(-1)
	if (parts.length < 2 || parts[0]!.localName !== 'rootExpr' || !last) return false
	if (last.localName !== 'stepExpr' || elementChildren(last)[0]?.localName !== 'xpathAxis') return false
	const declared = new Set(Array.from(path.getElementsByTagNameNS(XQUERYX, 'varName')).map(qualifiedName))
	return Array.from(path.getElementsByTagNameNS(XQUERYX, 'varRef')).every((reference) =>
		declared.has(qualifiedName(elementChildren(reference).find((part) => part.localName === 'name'))),
	)
}

/** The tree below an element as text, the same for two trees that say the same. */
function written(element: Element): string {
	let text = element.localName
	for (const attribute of Array.from(element.attributes)) {
		// the type the engine has worked out for a node of the tree is no part of what the tree says
		if (attribute.localName !== 'type' && attribute.prefix !== 'xmlns' && attribute.name !== 'xmlns') {
			text += `@${attribute.localName}=${JSON.stringify(attribute.value)}`
		}
	}
	const children = elementChildren(element)
	return children.length === 0 ? `${text}=${JSON.stringify(element.textContent ?? '')}` : `${text}(${children.map(written).join(',')})`
}

/** The paths of a rule set that are evaluated once per document, each as an expression of its own. */
export interface OncePaths {
	trees: Element[]
	/** The number of a path by what it says, so that the same path gets the same number everywhere. */
	keys: Map<string, number>
}

/**
 * Takes every path that depends on the document alone out of the syntax tree of an expression,
 * in place, and puts a call for its result where it stood. The paths go to `paths`.
 */
export function evaluateRootPathsOnce(tree: Element, paths: OncePaths): void {
	const factory = tree.ownerDocument
	const options = { language: LANGUAGE, namespaceResolver: (prefix: string) => (prefix === ONCE_PREFIX ? ONCE_NAMESPACE : null) }
	const parse = (text: string): Element => engine.parseScript(text, options, factory) as unknown as Element
	for (const path of Array.from(tree.getElementsByTagNameNS(XQUERYX, 'pathExpr'))) {
		// a path inside one that was taken out went with it
		if (!tree.contains(path) || !path.parentNode || !dependsOnDocumentOnly(path)) continue
		const text = written(path)
		let key = paths.keys.get(text)
		const call = parse(`${ONCE_PREFIX}:nodes(${key ?? paths.trees.length})`).getElementsByTagNameNS(XQUERYX, 'functionCallExpr')[0]
		if (!call) continue
		path.parentNode.replaceChild(call, path)
		if (key === undefined) {
			key = paths.trees.length
			// the path becomes the whole of an expression of its own
			const own = parse('/')
			const placeholder = own.getElementsByTagNameNS(XQUERYX, 'pathExpr')[0]!
			placeholder.parentNode!.replaceChild(path, placeholder)
			paths.trees.push(own)
			paths.keys.set(text, key)
		}
	}
}
