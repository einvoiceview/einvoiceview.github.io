// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Recalculates the amounts of an invoice and says where a stated amount is not the one that
// follows from the others. This is the viewer's own check, apart from the published rules, for
// two reasons:
//
// - The rules of EN 16931 allow some amounts a difference of just under one currency unit: the
//   VAT of a rate against net times rate, the taxable amount of a rate against its lines. And
//   they have no rule at all for a line: quantity times price against the line's amount. A
//   recipient who recalculates an invoice finds these differences of a cent, and so does this.
// - It works on the invoice as the viewer reads it, whatever the syntax or the profile. So it
//   also covers the documents the viewer has no rules for.
//
// The order of calculation is the one EN 16931 gives:
//
//   1. the net amount of a line: quantity times price per unit, plus the line's charges, minus
//      its allowances, rounded to the cent
//   2. sums of those rounded amounts: the sum of the lines, the taxable amount of each VAT rate
//   3. the VAT of each rate: taxable amount times rate, rounded to the cent once
//   4. the totals from these
//
// A system that adds up unrounded line amounts, or rounds the VAT line by line, comes to other
// cents. Where the stated VAT of a rate is what line by line rounding gives, the finding says so.
//
// An amount counts as stated correctly when it is what rounding gives by either common rule for
// a half cent (away from zero, or to the even digit). Amounts are compared to two decimal places.
//
// How much can be recalculated depends on the document. The viewer's model of an invoice is the
// one of EN 16931. For a document that is EN 16931 or a specification built on it without
// extensions, the model holds everything the amounts are made of, and all of them are
// recalculated. Other documents can carry amounts the model does not know: ZUGFeRD 1 and the
// profile EXTENDED have charges of their own and lines that only group others, the XRechnung
// extension has payments by third parties, the profile MINIMUM has no prepaid amount. For those
// only what stands on its own is recalculated: each line, the VAT of each rate, the VAT total
// and the total with VAT.

import { add, divide, isRoundingOf, multiply, parseExact, round, subtract, sum, toFixed, ZERO, type Exact } from '../decimal.ts'
import type { Detection } from '../detect.ts'
import type { AllowanceCharge, Amount, LineItem, Totals, VatBreakdown } from './model.ts'

/**
 * What is recalculated: lines, allowances and charges, the VAT breakdown and the totals. An
 * invoice has these, and so has an order, whose amounts are made up the same way.
 */
export interface Calculable {
	lines: LineItem[]
	allowancesCharges: AllowanceCharge[]
	vatBreakdown: VatBreakdown[]
	totals: Totals
}

export type DifferenceKind =
	| 'lineNet'
	| 'lineSum'
	| 'allowanceSum'
	| 'chargeSum'
	| 'netTotal'
	| 'taxableAmount'
	| 'vatAmount'
	| 'vatTotal'
	| 'gross'
	| 'due'

export interface Difference {
	kind: DifferenceKind
	/** For the amount of a line: the line's identifier, or its position where it has none. */
	line: string | null
	/** For an amount of the VAT breakdown: the rate it belongs to, as written, and the category. */
	rate: string | null
	category: string | null
	/** The amount as the invoice states it, what the calculation gives, and stated minus calculated. */
	stated: string
	calculated: string
	difference: string
	/** For the VAT of a rate: true when the stated amount is what rounding the VAT line by line and adding it up gives. */
	lineByLine: boolean
}

export interface Recalculation {
	/** How many amounts could be recalculated. Zero when the invoice gives too little to calculate with. */
	checked: number
	differences: Difference[]
	/** Whether every amount was recalculated, or only those that stand on their own. */
	scope: Scope
}

export type Scope = 'full' | 'partial'

const EN16931 = 'urn:cen.eu:en16931:2017'

/** How much of a document's amounts the viewer's model of an invoice holds. */
export function scopeOf(detection: Detection): Scope {
	const specification = detection.specification?.trim() ?? ''
	if (detection.syntax !== 'ubl' && detection.syntax !== 'cii') return 'partial'
	if (specification === EN16931) return 'full'
	// built on the standard as "compliant", and not extended by anything that is only "conformant"
	return specification.startsWith(`${EN16931}#compliant#`) && !specification.includes('#conformant#') ? 'full' : 'partial'
}

/**
 * The same for an order. The UBL order of Peppol BIS is made up like an invoice of EN 16931; of
 * the Cross Industry Order (Order-X) only what stands on its own is recalculated.
 */
export function scopeOfOrder(detection: Detection): Scope {
	return detection.syntax === 'ubl' ? 'full' : 'partial'
}

const PLACES = 2

const exact = (amount: Amount | null | undefined): Exact | null => parseExact(amount?.value)

// An amount an invoice may leave out, which then counts as zero. Null where it is there and is no
// number: then nothing is calculated with it.
const optional = (amount: Amount | null | undefined): Exact | null => (amount ? parseExact(amount.value) : ZERO)

function amounts(entries: AllowanceCharge[], charge: boolean): Exact[] | null {
	const values = entries.filter((entry) => entry.charge === charge).map((entry) => exact(entry.amount))
	return values.every((value): value is Exact => value !== null) ? values : null
}

// "19", "19.00" and "19.0" are the same rate; no rate is the rate 0
function rateKey(category: string | null, rate: string | null): string {
	const value = parseExact(rate) ?? ZERO
	return `${(category ?? '').trim()} ${toFixed(value, 6)}`
}

const ALWAYS: DifferenceKind[] = ['lineNet', 'vatAmount', 'vatTotal', 'gross']

export function recalculate(invoice: Calculable, scope: Scope): Recalculation {
	const differences: Difference[] = []
	let checked = 0

	const compare = (
		kind: DifferenceKind,
		stated: Exact | null,
		calculated: Exact | null,
		where: Partial<Pick<Difference, 'line' | 'rate' | 'category' | 'lineByLine'>> = {},
	): void => {
		if (stated === null || calculated === null) return
		if (scope === 'partial' && !ALWAYS.includes(kind)) return
		checked++
		const rounded = round(calculated, PLACES)
		if (isRoundingOf(stated, rounded)) return
		differences.push({
			kind,
			line: where.line ?? null,
			rate: where.rate ?? null,
			category: where.category ?? null,
			stated: toFixed(stated, PLACES),
			calculated: toFixed(rounded.value, PLACES),
			difference: toFixed(subtract(stated, rounded.value), PLACES),
			lineByLine: where.lineByLine ?? false,
		})
	}

	// 1. each line: quantity times price per unit, plus charges, minus allowances
	invoice.lines.forEach((line, index) => {
		const quantity = parseExact(line.quantity?.value)
		const price = exact(line.netPrice)
		const base = line.priceBaseQuantity ? parseExact(line.priceBaseQuantity.value) : { numerator: 1n, denominator: 1n }
		const charges = amounts(line.allowancesCharges, true)
		const allowances = amounts(line.allowancesCharges, false)
		if (quantity === null || price === null || base === null || charges === null || allowances === null) return
		const perUnit = divide(price, base)
		if (perUnit === null) return
		const calculated = subtract(add(multiply(quantity, perUnit), sum(charges)), sum(allowances))
		compare('lineNet', exact(line.netAmount), calculated, { line: line.id ?? String(index + 1) })
	})

	// 2. the sum of the lines, and of the allowances and charges of the document
	const lineNets = invoice.lines.map((line) => exact(line.netAmount))
	const allLinesStated = invoice.lines.length > 0 && lineNets.every((value): value is Exact => value !== null)
	if (allLinesStated) compare('lineSum', exact(invoice.totals.lineNet), sum(lineNets as Exact[]))

	const documentAllowances = amounts(invoice.allowancesCharges, false)
	const documentCharges = amounts(invoice.allowancesCharges, true)
	if (documentAllowances) compare('allowanceSum', exact(invoice.totals.allowances), sum(documentAllowances))
	if (documentCharges) compare('chargeSum', exact(invoice.totals.charges), sum(documentCharges))

	const lineTotal = exact(invoice.totals.lineNet)
	const allowanceTotal = optional(invoice.totals.allowances)
	const chargeTotal = optional(invoice.totals.charges)
	if (lineTotal && allowanceTotal && chargeTotal) {
		compare('netTotal', exact(invoice.totals.net), add(subtract(lineTotal, allowanceTotal), chargeTotal))
	}

	// 3. the VAT breakdown: what is taxable at each rate, and the VAT on it
	for (const entry of invoice.vatBreakdown) {
		const key = rateKey(entry.category, entry.rate)
		const where = { rate: entry.rate, category: entry.category }
		const taxable = exact(entry.taxableAmount)

		// the lines, allowances and charges of this category and rate
		const lines = invoice.lines.filter((line) => rateKey(line.vatCategory, line.vatRate) === key)
		const parts = invoice.allowancesCharges.filter((part) => rateKey(part.vatCategory, part.vatRate) === key)
		const lineAmounts = lines.map((line) => exact(line.netAmount))
		const partAmounts = parts.map((part) => exact(part.amount))
		const known =
			invoice.lines.every((line) => line.vatCategory !== null) &&
			lineAmounts.every((value): value is Exact => value !== null) &&
			partAmounts.every((value): value is Exact => value !== null)
		const signed = (parts as AllowanceCharge[]).map((part, index) => {
			const amount = partAmounts[index] ?? ZERO
			return part.charge ? amount : subtract(ZERO, amount)
		})
		// an invoice without lines (the profiles MINIMUM and BASIC WL) gives nothing to add up
		if (known && invoice.lines.length > 0) compare('taxableAmount', taxable, add(sum(lineAmounts as Exact[]), sum(signed)), where)

		const rate = parseExact(entry.rate) ?? ZERO
		const hundred: Exact = { numerator: 100n, denominator: 1n }
		const share = divide(rate, hundred)!
		if (taxable) {
			// what rounding the VAT of each part on its own and adding it up would give
			const eachRounded = known ? sum([...(lineAmounts as Exact[]), ...signed].map((amount) => round(multiply(amount, share), PLACES).value)) : null
			const stated = exact(entry.taxAmount)
			const lineByLine = stated !== null && eachRounded !== null && isRoundingOf(stated, { value: eachRounded, other: null })
			compare('vatAmount', stated, multiply(taxable, share), { ...where, lineByLine })
		}
	}

	// 4. the totals
	const vatAmounts = invoice.vatBreakdown.map((entry) => exact(entry.taxAmount))
	if (invoice.vatBreakdown.length > 0 && vatAmounts.every((value): value is Exact => value !== null)) {
		compare('vatTotal', exact(invoice.totals.vat), sum(vatAmounts as Exact[]))
	}
	const net = exact(invoice.totals.net)
	const gross = exact(invoice.totals.gross)
	const vat = optional(invoice.totals.vat)
	if (net && vat) compare('gross', gross, add(net, vat))
	const paid = optional(invoice.totals.paid)
	const rounding = optional(invoice.totals.rounding)
	if (gross && paid && rounding) compare('due', exact(invoice.totals.due), add(subtract(gross, paid), rounding))

	return { checked, differences, scope }
}
