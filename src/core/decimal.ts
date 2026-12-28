// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Exact arithmetic on the amounts of a document. An amount is written as a decimal number, and
// recalculating an invoice to the cent must not introduce an error of its own: 0.25 x 80.50 is
// 20.125 and nothing near it. Values are fractions of two whole numbers of any length, so that
// sums, products and quotients are exact, and rounding happens once, where it is asked for.

/** A fraction: numerator over denominator, the denominator positive. */
export interface Exact {
	numerator: bigint
	denominator: bigint
}

export const ZERO: Exact = { numerator: 0n, denominator: 1n }

/**
 * Reads a decimal number as it stands in a document: an optional sign, digits, an optional
 * fraction. Null for anything else, so that a value that is no number is not calculated with.
 */
export function parseExact(text: string | null | undefined): Exact | null {
	const match = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec((text ?? '').trim())
	if (!match) return null
	const [, sign = '', whole = '', fraction = ''] = match
	if (whole === '' && fraction === '') return null
	const numerator = BigInt((whole || '0') + fraction)
	return { numerator: sign === '-' ? -numerator : numerator, denominator: 10n ** BigInt(fraction.length) }
}

export function add(a: Exact, b: Exact): Exact {
	return { numerator: a.numerator * b.denominator + b.numerator * a.denominator, denominator: a.denominator * b.denominator }
}

export function subtract(a: Exact, b: Exact): Exact {
	return add(a, { numerator: -b.numerator, denominator: b.denominator })
}

export function multiply(a: Exact, b: Exact): Exact {
	return { numerator: a.numerator * b.numerator, denominator: a.denominator * b.denominator }
}

/** The quotient, or null when the divisor is zero. */
export function divide(a: Exact, b: Exact): Exact | null {
	if (b.numerator === 0n) return null
	const negative = b.numerator < 0n
	return {
		numerator: a.numerator * (negative ? -b.denominator : b.denominator),
		denominator: a.denominator * (negative ? -b.numerator : b.numerator),
	}
}

export function sum(values: Exact[]): Exact {
	return values.reduce(add, ZERO)
}

export function equal(a: Exact, b: Exact): boolean {
	return a.numerator * b.denominator === b.numerator * a.denominator
}

/** Negative, zero or positive, as the first value is smaller than, equal to or larger than the second. */
export function compare(a: Exact, b: Exact): number {
	const difference = a.numerator * b.denominator - b.numerator * a.denominator
	return difference < 0n ? -1 : difference > 0n ? 1 : 0
}

export function isZero(value: Exact): boolean {
	return value.numerator === 0n
}

export interface Rounded {
	/** The value rounded to the places asked for, a half rounded away from zero (commercial rounding). */
	value: Exact
	/**
	 * Set when the value lay exactly on a half: the neighbour on the other side. Another common
	 * rule rounds a half to the even digit, so either can be what a correct system gives.
	 */
	other: Exact | null
}

/** Rounds to a number of decimal places. */
export function round(value: Exact, places: number): Rounded {
	const scale = 10n ** BigInt(places)
	const negative = value.numerator < 0n
	const scaled = (negative ? -value.numerator : value.numerator) * scale
	const whole = scaled / value.denominator
	const rest = scaled % value.denominator
	const half = rest * 2n === value.denominator
	const up = rest * 2n >= value.denominator
	const signed = (digits: bigint): Exact => ({ numerator: negative ? -digits : digits, denominator: scale })
	return { value: signed(up ? whole + 1n : whole), other: half ? signed(whole) : null }
}

/** Whether a stated value is what rounding gives, by either rule for a half. */
export function isRoundingOf(stated: Exact, rounded: Rounded): boolean {
	return equal(stated, rounded.value) || (rounded.other !== null && equal(stated, rounded.other))
}

/** The value with a fixed number of decimal places, as plain text with a point: "-1234.50". */
export function toFixed(value: Exact, places: number): string {
	const rounded = round(value, places).value
	const negative = rounded.numerator < 0n
	const digits = (negative ? -rounded.numerator : rounded.numerator).toString().padStart(places + 1, '0')
	const whole = digits.slice(0, digits.length - places)
	return `${negative ? '-' : ''}${whole}${places > 0 ? `.${digits.slice(digits.length - places)}` : ''}`
}
