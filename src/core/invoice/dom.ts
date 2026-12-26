// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Small helpers for reading values out of an XML document. Elements are matched by local name
// alone: the namespaces of the building blocks differ between the versions of a syntax, their
// names do not. A name may be given as a list of alternatives, for the places where an older
// version of a syntax calls the same thing differently.

import type { Address, Amount, Identifier, Period, Quantity } from './model.ts'

export type Name = string | readonly string[]

function matches(element: Element, name: Name): boolean {
	return typeof name === 'string' ? element.localName === name : name.includes(element.localName)
}

export function children(parent: Element | null | undefined, name: Name): Element[] {
	const found: Element[] = []
	if (parent) {
		for (let node = parent.firstElementChild; node; node = node.nextElementSibling) {
			if (matches(node, name)) found.push(node)
		}
	}
	return found
}

export function child(parent: Element | null | undefined, name: Name): Element | null {
	if (parent) {
		for (let node = parent.firstElementChild; node; node = node.nextElementSibling) {
			if (matches(node, name)) return node
		}
	}
	return null
}

/** Follows a path of child names. Null as soon as one step is missing. */
export function descend(parent: Element | null | undefined, ...path: Name[]): Element | null {
	let current: Element | null = parent ?? null
	for (const name of path) {
		current = child(current, name)
		if (!current) return null
	}
	return current
}

export function text(element: Element | null | undefined): string | null {
	const value = element?.textContent?.trim()
	return value ? value : null
}

export function textAt(parent: Element | null | undefined, ...path: Name[]): string | null {
	return text(descend(parent, ...path))
}

export function attribute(element: Element | null | undefined, name: string): string | null {
	const value = element?.getAttribute(name)?.trim()
	return value ? value : null
}

export function amount(element: Element | null | undefined, documentCurrency: string | null): Amount | null {
	const value = text(element)
	return value === null ? null : { value, currency: attribute(element, 'currencyID') ?? documentCurrency }
}

export function quantity(element: Element | null | undefined): Quantity | null {
	const value = text(element)
	return value === null ? null : { value, unit: attribute(element, 'unitCode') }
}

export function identifier(element: Element | null | undefined, schemeAttribute = 'schemeID'): Identifier | null {
	const value = text(element)
	return value === null ? null : { value, scheme: attribute(element, schemeAttribute) }
}

export function period(start: string | null, end: string | null): Period | null {
	return start === null && end === null ? null : { start, end }
}

export function address(
	lines: (string | null)[],
	city: string | null,
	postCode: string | null,
	subdivision: string | null,
	country: string | null,
): Address | null {
	const filled = lines.filter((line): line is string => line !== null)
	if (filled.length === 0 && city === null && postCode === null && subdivision === null && country === null) {
		return null
	}
	return { lines: filled, city, postCode, subdivision, country }
}

/** A date written as YYYY-MM-DD or YYYYMMDD, brought to YYYY-MM-DD. Anything else stays as it is. */
export function isoDate(raw: string | null): string | null {
	if (raw === null) return null
	const match = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(raw)
	return match ? `${match[1]}-${match[2]}-${match[3]}` : raw
}

export function present<T>(value: T | null | undefined): value is T {
	return value !== null && value !== undefined
}
