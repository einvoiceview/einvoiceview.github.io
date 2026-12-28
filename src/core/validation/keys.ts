// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The rules of Peppol for orders ask whether a line number occurs once:
//
//     <xsl:key name="k_lineId" match="cac:LineItem" use="cbc:ID"/>
//     count(key('k_lineId', cbc:ID)) = 1
//
// A key is a thing of XSLT: an index of the document's nodes by a value of theirs, and key()
// hands out the nodes that have a given value. The engine here has neither. So a key is read
// along with the rules, and key() becomes a call that is answered from an index which the check
// of a document builds once, when a rule first asks (evaluate.ts). Looking each line up in all
// the others without an index would take the number of lines squared.

import { engine } from './engine.ts'

export const KEY_NAMESPACE = 'urn:einvoiceview:key'
export const KEY_PREFIX = 'eivkey'

const XSLT = 'http://www.w3.org/1999/XSL/Transform'

/** A key as the rule file declares it. */
export interface KeyDefinition {
	name: string
	/** Which nodes are in the index, as an XSLT match pattern. */
	match: string
	/** The expression that gives a node's values, evaluated at the node. */
	use: string
}

/** What a check of one document keeps for the keys. */
export interface KeyContext {
	/** The nodes the key with this number has for any of these values, in document order. */
	key(number: number, values: string[]): Node[]
}

/** The keys a rule file declares, in the order it declares them. */
export function readKeys(schema: Document): KeyDefinition[] {
	return Array.from(schema.getElementsByTagNameNS(XSLT, 'key')).map((key) => ({
		name: key.getAttribute('name') ?? '',
		match: key.getAttribute('match') ?? '',
		use: key.getAttribute('use') ?? '',
	}))
}

let registered = false

/** Makes the call that answers key() known to the engine. Safe to call more than once. */
export function registerKeys(): void {
	if (registered) return
	registered = true
	engine.registerCustomXPathFunction(
		{ namespaceURI: KEY_NAMESPACE, localName: 'nodes' },
		// the values as text: a key compares what a document holds as text
		['xs:integer', 'xs:string*'],
		'node()*',
		(context: { currentContext: unknown }, number: number, values: string[]) => (context.currentContext as KeyContext).key(number, values) as never,
	)
}

/** Where the bracket that opens at `open` closes, or -1. Brackets inside quotes do not count. */
function closing(text: string, open: number): number {
	let depth = 0
	let quote: string | null = null
	for (let index = open; index < text.length; index++) {
		const character = text[index]!
		if (quote !== null) {
			if (character === quote) quote = null
		} else if (character === '"' || character === "'") quote = character
		else if (character === '(') depth++
		else if (character === ')' && --depth === 0) return index
	}
	return -1
}

const KEY_CALL = /(^|[^\w:.$-])key\(\s*(?:'([^']*)'|"([^"]*)")\s*,/g

/**
 * Turns the calls of key() in an expression of a rule into calls the engine can answer. A call
 * that names no key of the rule file, or names it other than as text, is refused: the rule could
 * not be evaluated, and that should show when the rules are read, not on some document.
 */
export function useKeys(expression: string, keys: KeyDefinition[], ruleSet: string): string {
	if (!expression.includes('key(')) return expression
	let result = ''
	let from = 0
	KEY_CALL.lastIndex = 0
	for (let match = KEY_CALL.exec(expression); match; match = KEY_CALL.exec(expression)) {
		const name = match[2] ?? match[3] ?? ''
		const number = keys.findIndex((key) => key.name === name)
		if (number < 0) throw new Error(`Rule set ${ruleSet} asks for the key ${name}, which it does not declare`)
		const open = match.index + match[1]!.length + 'key'.length
		const end = closing(expression, open)
		if (end < 0) throw new Error(`Rule set ${ruleSet} calls key() in a way that is not supported: ${expression}`)
		// the value is itself an expression and may ask for a key
		const value = useKeys(expression.slice(KEY_CALL.lastIndex, end), keys, ruleSet).trim()
		result += `${expression.slice(from, match.index)}${match[1]}${KEY_PREFIX}:nodes(${number}, ${value})`
		from = end + 1
		KEY_CALL.lastIndex = from
	}
	result += expression.slice(from)
	if (/(^|[^\w:.$-])key\s*\(/.test(result)) throw new Error(`Rule set ${ruleSet} calls key() in a way that is not supported: ${expression}`)
	return result
}
