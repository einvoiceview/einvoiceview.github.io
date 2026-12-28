// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Cash discount ("Skonto") as XRechnung writes it into the payment terms (BT-20): one line per
// offer, such as "#SKONTO#TAGE=14#PROZENT=2.25#", optionally with the amount the percentage is
// taken from, "#BASISBETRAG=357.93#". After the XRechnung specification 3.0.2, on BT-20: without
// a base amount the percentage is taken from the amount due (BT-115). The specification does not
// say from which day the days count, so no date is worked out here.
//
// The lines are read with the pattern the rule BR-DE-18 holds them to. A line that does not fit
// it stays what it is: text of the payment terms.

import { divide, multiply, parseExact, round, subtract, toFixed } from '../decimal.ts'
import type { Amount } from './model.ts'

export interface CashDiscount {
	/** Within how many days. */
	days: string
	/** The percentage, as written: "2.25". */
	percent: string
	/** The amount the percentage is taken from, where the line names one. Otherwise it is the amount due. */
	base: string | null
	/** What is taken off, and what is left to pay of the amount due. Null where the amounts are not there to calculate with. */
	discount: string | null
	payable: string | null
}

const LINE = /^#SKONTO#TAGE=([0-9]+)#PROZENT=([0-9]+\.[0-9]{2})(?:#BASISBETRAG=(-?[0-9]+\.[0-9]{2}))?#$/

/**
 * Takes the cash discount lines out of the payment terms.
 *
 * @returns the offers, and what is left of the terms as text (null when nothing is)
 */
export function readCashDiscount(terms: string | null, due: Amount | null): { offers: CashDiscount[]; text: string | null } {
	if (terms === null) return { offers: [], text: null }
	const offers: CashDiscount[] = []
	const rest: string[] = []
	const hundred = parseExact('100')!
	const amountDue = parseExact(due?.value)
	for (const line of terms.split(/\r?\n/)) {
		const match = LINE.exec(line.trim())
		if (!match) {
			rest.push(line)
			continue
		}
		const [, days = '', percent = '', base] = match
		const from = base === undefined ? amountDue : parseExact(base)
		const rate = parseExact(percent)
		const discount = from && rate ? round(multiply(from, divide(rate, hundred)!), 2).value : null
		offers.push({
			days,
			percent,
			base: base ?? null,
			discount: discount ? toFixed(discount, 2) : null,
			payable: discount && amountDue ? toFixed(subtract(amountDue, discount), 2) : null,
		})
	}
	const text = rest.join('\n').trim()
	return { offers, text: text === '' ? null : text }
}
