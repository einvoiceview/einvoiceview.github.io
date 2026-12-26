// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The rules are written for an XSLT 2.0 processor that computes decimals and integers exactly.
// fontoxpath does not, in three places. Each was found by running the official unit tests and
// damaged invoices against a reference processor, and each is repaired here from outside the
// engine, by rewriting the affected spots of an expression before it is evaluated:
//
// 1. Decimals are computed in binary floating point: 0.1 + 0.2 is not 0.3, and a correct invoice
//    with 336.90 + 0.01 = 336.91 fails the rule that checks the amount due. After every addition,
//    subtraction, multiplication, division and sum, a decimal result is brought back to
//    15 significant digits, which removes the noise and leaves any amount with up to 15 digits as
//    exact arithmetic gives it.
// 2. Integers end at 15 digits. The IBAN checksum computes the remainder of a number with 24:
//    as an integer that raises an error, as a decimal it gives a wrong result without one.
//    "xs:integer(X) mod N" and "xs:decimal(X) mod N" are sent to a helper that computes exactly.
// 3. format-integer ignores its picture: format-integer(5, '00') gives "5", not "05".
//    Zero-padded pictures are sent to a helper.

import { engine, LANGUAGE } from './engine.ts'

export const EXACT_NAMESPACE = 'urn:einvoiceview:exact'
export const EXACT_PREFIX = 'eivexact'

const XQUERYX = 'http://www.w3.org/2005/XQueryX'
const XML_SCHEMA = 'http://www.w3.org/2001/XMLSchema'

let registered = false

/** Makes the exact helpers known to the engine. Safe to call more than once. */
export function registerHelpers(): void {
	if (registered) return
	registered = true

	engine.registerCustomXPathFunction(
		{ namespaceURI: EXACT_NAMESPACE, localName: 'snap' },
		['xs:decimal?'],
		'xs:decimal?',
		(_context: unknown, value: number | null) =>
			value === null || !Number.isFinite(value) ? value : Number(value.toPrecision(15)),
	)

	engine.registerCustomXPathFunction(
		{ namespaceURI: EXACT_NAMESPACE, localName: 'bigmod' },
		['xs:string?', 'xs:integer'],
		'xs:integer?',
		(_context: unknown, digits: string | null, modulus: number) => {
			if (digits === null) return null
			const value = digits.trim()
			// what the cast it stands in for would have refused
			if (!/^[+-]?[0-9]+$/.test(value)) throw new Error(`FORG0001: "${value.slice(0, 30)}" is not an integer`)
			return Number(BigInt(value) % BigInt(modulus))
		},
	)

	engine.registerCustomXPathFunction(
		{ namespaceURI: EXACT_NAMESPACE, localName: 'format-integer' },
		['xs:integer?', 'xs:string'],
		'xs:string',
		(_context: unknown, value: number | null, picture: string) => {
			// Any other picture is refused, so that the rule counts as not evaluated instead of
			// giving a wrong answer.
			if (!/^0+$/.test(picture)) throw new Error(`format-integer picture "${picture}" is not supported`)
			return value === null ? '' : String(value).padStart(picture.length, '0')
		},
	)
}

// The position after the bracket that closes the one before `open`.
function afterClosingBracket(text: string, open: number): number {
	let depth = 1
	let quote: string | null = null
	let position = open
	for (; position < text.length && depth > 0; position++) {
		const character = text[position]
		if (quote !== null) {
			if (character === quote) quote = null
		} else if (character === '"' || character === "'") quote = character
		else if (character === '(') depth++
		else if (character === ')') depth--
	}
	return position
}

/** Repairs 2 and 3: works on the text of an expression. */
export function repairNumbers(expression: string): string {
	let rest = expression.replace(/(^|[^\w:-])format-integer\(/g, `$1${EXACT_PREFIX}:format-integer(`)
	let out = ''
	for (;;) {
		const cast = /xs:(?:integer|decimal)\(/.exec(rest)
		if (!cast) return out + rest
		const open = cast.index + cast[0].length
		const close = afterClosingBracket(rest, open)
		const modulo = /^\s*mod\s+([0-9]+)/.exec(rest.slice(close))
		if (modulo) {
			const inner = repairNumbers(rest.slice(open, close - 1))
			out += `${rest.slice(0, cast.index)}${EXACT_PREFIX}:bigmod(string(${inner}), ${modulo[1]})`
			rest = rest.slice(close + modulo[0].length)
		} else {
			out += rest.slice(0, open)
			rest = rest.slice(open)
		}
	}
}

const ARITHMETIC = new Set(['addOp', 'subtractOp', 'multiplyOp', 'divOp'])

// Only decimals are repaired. An integer stays an integer and a double stays a double: the type
// of a value decides what may be done with it. The 0 marks where the wrapped expression goes.
const WRAPPER =
	`let $${EXACT_PREFIX}value := 0 return ` +
	`if ($${EXACT_PREFIX}value instance of xs:decimal and not($${EXACT_PREFIX}value instance of xs:integer)) ` +
	`then ${EXACT_PREFIX}:snap($${EXACT_PREFIX}value) else $${EXACT_PREFIX}value`

let factory: Document | null = null
let wrapper: Element | null = null
let wrapperCount = 0

function elementChildren(element: Element): Element[] {
	return Array.from(element.childNodes).filter((node): node is Element => node.nodeType === 1)
}

function isSum(element: Element): boolean {
	return (
		element.localName === 'functionCallExpr' &&
		elementChildren(element).some(
			(child) =>
				child.localName === 'functionName' &&
				child.textContent === 'sum' &&
				!child.getAttributeNS(XQUERYX, 'prefix'),
		)
	)
}

function wrap(target: Element): void {
	const copy = wrapper!.cloneNode(true) as Element
	// each use gets a variable name of its own: the engine refuses the same name twice in a scope
	const from = `${EXACT_PREFIX}value`
	const unique = `${from}${++wrapperCount}`
	for (const element of Array.from(copy.getElementsByTagNameNS(XQUERYX, '*'))) {
		if (element.childNodes.length === 1 && element.firstChild?.nodeType === 3 && element.textContent === from) {
			element.textContent = unique
		}
	}
	const placeholder = copy.getElementsByTagNameNS(XQUERYX, 'integerConstantExpr')[0]!
	target.parentNode!.replaceChild(copy, target)
	placeholder.parentNode!.replaceChild(target, placeholder)
}

/**
 * Repair 1: works on the syntax tree of an expression. Returns the tree, or the expression as it
 * came when the engine cannot parse it; evaluating it then reports what is wrong.
 */
export function repairDecimals(expression: string): string | Element {
	registerHelpers()
	factory ??= new DOMParser().parseFromString('<x/>', 'application/xml')
	const options = {
		language: LANGUAGE,
		namespaceResolver: (prefix: string) =>
			prefix === EXACT_PREFIX ? EXACT_NAMESPACE : prefix === 'xs' ? XML_SCHEMA : null,
	}
	// the engine describes the tree it returns with a small type of its own; it is a DOM element
	const parse = (text: string, settings: object): Element =>
		engine.parseScript(text, settings, factory!) as unknown as Element
	try {
		wrapper ??= parse(WRAPPER, options).getElementsByTagNameNS(XQUERYX, 'flworExpr')[0]!
		const tree = parse(expression, { language: LANGUAGE })
		const targets: Element[] = []
		const visit = (element: Element): void => {
			if (element.namespaceURI === XQUERYX && (ARITHMETIC.has(element.localName) || isSum(element))) {
				targets.push(element)
			}
			for (const child of elementChildren(element)) visit(child)
		}
		visit(tree)
		for (const target of targets) wrap(target)
		return tree
	} catch {
		return expression
	}
}
