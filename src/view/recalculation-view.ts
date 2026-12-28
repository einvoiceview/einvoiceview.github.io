// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Puts what the recalculation of an invoice found into words for a reader: which amount, what
// the invoice states, what follows from the other amounts, and by how much the two differ.

import type { Difference } from '../core/invoice/recalculate.ts'
import type { Messages } from '../i18n.ts'
import type { Format } from './formatting.ts'

export interface DifferenceRow {
	/** Which amount: "Position 3: Nettobetrag", "Umsatzsteuer 19 %". */
	label: string
	/** What it is calculated from. */
	from: string
	stated: string
	calculated: string
	/** Stated minus calculated, with its sign. */
	difference: string
	/** A remark on how the stated amount comes about, where the recalculation can tell. */
	note: string | null
}

export function describeDifferences(differences: Difference[], currency: string | null, texts: Messages, format: Format): DifferenceRow[] {
	const amount = (value: string): string => format.amount({ value, currency })
	return differences.map((entry) => {
		const kind = texts.recalcKinds[entry.kind]
		// the line for the amount of a line, the rate for an amount of the VAT breakdown
		const where = entry.line ?? (entry.rate !== null ? format.percent(entry.rate) : (entry.category ?? ''))
		const signed = entry.difference.startsWith('-') ? `−${amount(entry.difference.slice(1))}` : `+${amount(entry.difference)}`
		return {
			label: kind.label(where),
			from: kind.from,
			stated: amount(entry.stated),
			calculated: amount(entry.calculated),
			difference: signed,
			note: entry.lineByLine ? texts.recalcLineByLine : null,
		}
	})
}
