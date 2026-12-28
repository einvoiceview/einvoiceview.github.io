// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The rules are written for an XSLT 2.0 processor that computes decimals and integers exactly.
// fontoxpath does not, in three places. Each was found by running the official unit tests and
// damaged invoices against a reference processor, and each is repaired here from outside the
// engine, by rewriting the affected spots of an expression before it is evaluated:
//
// 1. Decimals are computed in binary floating point: 0.1 + 0.2 is not 0.3, and a correct invoice
//    with 336.90 + 0.01 = 336.91 fails the rule that checks the amount due. Additions,
//    subtractions, multiplications and sums of decimals are therefore computed again on the
//    decimal digits of the values, with whole numbers of any length, and that result is used.
//    Rounding the result is not enough: 18310.63 - 17808.00 gives 502.630000000001, wrong in
//    the fifteenth digit, because the digits in front cancel. A division has no exact decimal
//    result in general; its result is brought back to 15 significant digits.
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

/** A decimal as a whole number and the count of its decimal places: 18310.63 is 1831063 and 2. */
interface Scaled {
	digits: bigint
	scale: number
}

/**
 * The decimal digits of a number. The engine holds a decimal as a floating point number; the
 * shortest text that gives the same number back is the decimal it stands for, as long as that
 * has no more than 15 significant digits.
 */
function scaled(value: number): Scaled | null {
	if (!Number.isFinite(value)) return null
	const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(value))
	if (!match) return null
	const [, sign = '', whole = '', fraction = '', exponent = '0'] = match
	let digits = BigInt(whole + fraction)
	let scale = fraction.length - Number(exponent)
	if (scale < 0) {
		digits *= 10n ** BigInt(-scale)
		scale = 0
	}
	return { digits: sign ? -digits : digits, scale }
}

function unscaled({ digits, scale }: Scaled): number {
	const negative = digits < 0n
	const text = (negative ? -digits : digits).toString().padStart(scale + 1, '0')
	const whole = text.slice(0, text.length - scale)
	return Number(`${negative ? '-' : ''}${whole}${scale > 0 ? `.${text.slice(text.length - scale)}` : ''}`)
}

function aligned(a: Scaled, b: Scaled): [bigint, bigint, number] {
	const scale = Math.max(a.scale, b.scale)
	return [a.digits * 10n ** BigInt(scale - a.scale), b.digits * 10n ** BigInt(scale - b.scale), scale]
}

/** The sum, difference or product of two decimals, computed on their digits. */
export function exactly(operation: 'add' | 'subtract' | 'multiply', a: number, b: number): number {
	const x = scaled(a)
	const y = scaled(b)
	if (!x || !y) return operation === 'add' ? a + b : operation === 'subtract' ? a - b : a * b
	if (operation === 'multiply') return unscaled({ digits: x.digits * y.digits, scale: x.scale + y.scale })
	const [left, right, scale] = aligned(x, y)
	return unscaled({ digits: operation === 'add' ? left + right : left - right, scale })
}

/** The sum of decimals, computed on their digits. */
export function exactSum(values: number[]): number {
	let total: Scaled = { digits: 0n, scale: 0 }
	for (const value of values) {
		const next = scaled(value)
		if (!next) return values.reduce((sum, entry) => sum + entry, 0)
		const [left, right, scale] = aligned(total, next)
		total = { digits: left + right, scale }
	}
	return unscaled(total)
}

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/**
 * Whether a text that starts like a date (or a date with a time) names a day of the calendar.
 * A text of another form is none of this function's business and passes: the engine judges it.
 */
export function dayExists(text: string): boolean {
	const date = /^\s*(-?)([0-9]{4,})-([0-9]{2})-([0-9]{2})(?![0-9])/.exec(text)
	if (!date) return true
	const year = Number(date[2]) * (date[1] ? -1 : 1)
	const month = Number(date[3])
	const day = Number(date[4])
	if (month < 1 || month > 12 || day < 1) return false
	const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
	return day <= (month === 2 && leap ? 29 : DAYS[month - 1]!)
}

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

	for (const operation of ['add', 'subtract', 'multiply'] as const) {
		engine.registerCustomXPathFunction(
			{ namespaceURI: EXACT_NAMESPACE, localName: operation },
			['xs:decimal?', 'xs:decimal?'],
			'xs:decimal?',
			(_context: unknown, a: number | null, b: number | null) => (a === null || b === null ? null : exactly(operation, a, b)),
		)
	}

	engine.registerCustomXPathFunction(
		{ namespaceURI: EXACT_NAMESPACE, localName: 'sum' },
		['xs:decimal*'],
		'xs:decimal',
		(_context: unknown, values: number[]) => exactSum(values),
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

	// Repair 4. Asked whether a text is a date, the engine looks at its form alone and takes
	// "2019-09-31" for one. A date has to be a day there is.
	engine.registerCustomXPathFunction(
		{ namespaceURI: EXACT_NAMESPACE, localName: 'days-exist' },
		['xs:string*'],
		'xs:boolean',
		(_context: unknown, values: string[]) => values.every(dayExists),
	)
	engine.registerCustomXPathFunction({ namespaceURI: EXACT_NAMESPACE, localName: 'day' }, ['xs:string'], 'xs:string', (_context: unknown, value: string) => {
		// what the cast it stands before would have refused
		if (!dayExists(value)) throw new Error(`FORG0001: "${value.trim().slice(0, 30)}" is not a day of the calendar`)
		return value
	})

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

// Only decimals are repaired. An integer stays an integer and a double stays a double: the type
// of a value decides what may be done with it. So the engine computes the result its own way
// first, and only where that is a decimal which is no integer, the repaired result takes its
// place. The numbers 1 and 2 mark where the parts of the wrapped expression go.
const VALUE = `${EXACT_PREFIX}value`
const LEFT = `${EXACT_PREFIX}left`
const RIGHT = `${EXACT_PREFIX}right`
const ITEMS = `${EXACT_PREFIX}items`
const IS_DECIMAL = `$${VALUE} instance of xs:decimal and not($${VALUE} instance of xs:integer)`

const binary = (operator: string, helper: string): string =>
	`let $${LEFT} := 1, $${RIGHT} := 2, $${VALUE} := $${LEFT} ${operator} $${RIGHT} return ` +
	`if (${IS_DECIMAL}) then ${EXACT_PREFIX}:${helper}($${LEFT}, $${RIGHT}) else $${VALUE}`

const WRAPPERS = {
	addOp: binary('+', 'add'),
	subtractOp: binary('-', 'subtract'),
	multiplyOp: binary('*', 'multiply'),
	// a sum of one argument: the items are added on their digits
	sum: `let $${ITEMS} := data(1), $${VALUE} := sum($${ITEMS}) return if (${IS_DECIMAL}) then ${EXACT_PREFIX}:sum($${ITEMS}) else $${VALUE}`,
	// a division, and a sum with a value for the empty case: the result is rounded
	rounded: `let $${VALUE} := 1 return if (${IS_DECIMAL}) then ${EXACT_PREFIX}:snap($${VALUE}) else $${VALUE}`,
	// "castable as xs:date": the engine's answer (mark 1), and that the day exists (mark 2 is the value once more)
	castableDay: `let $${ITEMS} := 2 return (1) and ${EXACT_PREFIX}:days-exist(for $${VALUE} in $${ITEMS} return string($${VALUE}))`,
	// the value handed to xs:date(): each item as it is, unless it names a day that does not exist
	day: `for $${VALUE} in (1) return ${EXACT_PREFIX}:day(string($${VALUE}))`,
} as const

type WrapperKind = keyof typeof WRAPPERS

let factory: Document | null = null
const wrappers = new Map<WrapperKind, Element>()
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

const DATE_TYPES = new Set(['date', 'dateTime'])

/** Whether a name in the syntax tree is xs:date or xs:dateTime. */
function isDateType(name: Element | undefined): boolean {
	return !!name && DATE_TYPES.has(name.textContent ?? '') && name.getAttributeNS(XQUERYX, 'prefix') === 'xs'
}

/** How an expression is wrapped and which of its parts go into the wrapper, or null. */
function wrapping(element: Element): { kind: WrapperKind; parts: Element[]; target?: Element } | null {
	if (element.namespaceURI !== XQUERYX) return null
	const name = element.localName
	if (name === 'castableExpr') {
		const [argument, type] = elementChildren(element)
		const value = argument ? elementChildren(argument)[0] : undefined
		const isDate = type?.localName === 'singleType' && isDateType(elementChildren(type).find((child) => child.localName === 'atomicType'))
		// the test itself stays; a copy of its value goes to the question whether the day exists
		return isDate && value ? { kind: 'castableDay', parts: [element, value.cloneNode(true) as Element] } : null
	}
	if (name === 'functionCallExpr' && isDateType(elementChildren(element).find((child) => child.localName === 'functionName'))) {
		const list = elementChildren(element).find((child) => child.localName === 'arguments')
		const given = list ? elementChildren(list) : []
		// xs:date(value): the value is wrapped, the call stays
		return given.length === 1 ? { kind: 'day', parts: [given[0]!], target: given[0]! } : null
	}
	if (name === 'addOp' || name === 'subtractOp' || name === 'multiplyOp') {
		const operands = elementChildren(element).map((operand) => elementChildren(operand))
		const [first, second] = operands
		// two operands with one expression each is what the engine's parser gives; anything else is left to rounding
		if (operands.length === 2 && first?.length === 1 && second?.length === 1) return { kind: name, parts: [first[0]!, second[0]!] }
		return { kind: 'rounded', parts: [element] }
	}
	if (name === 'divOp') return { kind: 'rounded', parts: [element] }
	if (isSum(element)) {
		const list = elementChildren(element).find((child) => child.localName === 'arguments')
		const given = list ? elementChildren(list) : []
		return given.length === 1 ? { kind: 'sum', parts: [given[0]!] } : { kind: 'rounded', parts: [element] }
	}
	return null
}

function wrap(target: Element, kind: WrapperKind, parts: Element[]): void {
	const copy = wrappers.get(kind)!.cloneNode(true) as Element
	// each use gets variable names of its own: the engine refuses the same name twice in a scope
	const count = ++wrapperCount
	const names = new Set([VALUE, LEFT, RIGHT, ITEMS])
	for (const element of Array.from(copy.getElementsByTagNameNS(XQUERYX, '*'))) {
		if (element.childNodes.length === 1 && element.firstChild?.nodeType === 3 && names.has(element.textContent ?? '')) {
			element.textContent = `${element.textContent}${count}`
		}
	}
	// the marks, by their number
	const marks = new Map<string, Element>()
	for (const constant of Array.from(copy.getElementsByTagNameNS(XQUERYX, 'integerConstantExpr'))) {
		marks.set(constant.textContent?.trim() ?? '', constant)
	}
	target.parentNode!.replaceChild(copy, target)
	parts.forEach((part, index) => {
		const mark = marks.get(String(index + 1))!
		mark.parentNode!.replaceChild(part, mark)
	})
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
		if (wrappers.size === 0) {
			for (const [kind, text] of Object.entries(WRAPPERS)) {
				wrappers.set(kind as WrapperKind, parse(text, options).getElementsByTagNameNS(XQUERYX, 'flworExpr')[0]!)
			}
		}
		const tree = parse(expression, { language: LANGUAGE })
		const targets: { target: Element; kind: WrapperKind; parts: Element[] }[] = []
		const visit = (element: Element): void => {
			const found = wrapping(element)
			if (found) targets.push({ target: element, ...found })
			for (const child of elementChildren(element)) visit(child)
		}
		visit(tree)
		for (const { target, kind, parts } of targets) wrap(target, kind, parts)
		return tree
	} catch {
		return expression
	}
}
