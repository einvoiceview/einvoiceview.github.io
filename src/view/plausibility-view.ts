// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Puts the remarks on identifiers and dates of an invoice into words for a reader.

import type { Remark } from '../core/invoice/plausibility.ts'
import type { Messages } from '../i18n.ts'
import type { Format } from './formatting.ts'

export interface RemarkRow {
	/** What the remark is about: "IBAN: Zahlungskonto", "Fälligkeit". */
	label: string
	/** The remark itself, with the values it is about. */
	text: string
}

export function describeRemarks(remarks: Remark[], texts: Messages, format: Format): RemarkRow[] {
	return remarks.map((entry) => {
		const kind = texts.plausKinds[entry.kind]
		const whose =
			entry.kind === 'periodReversed'
				? entry.line !== null
					? texts.plausLine(entry.line)
					: texts.plausInvoicePeriod
				: entry.role !== null
					? texts.plausRoles[entry.role]
					: ''
		if (entry.kind === 'vatIdForm') {
			// "DE 9": the country code the number starts with. Greece uses EL, Northern Ireland XI.
			const code = (entry.other ?? '').slice(0, 2)
			const country = code === 'XI' ? texts.northernIreland : format.country(code === 'EL' ? 'GR' : code)
			return { label: kind.label(whose), text: kind.text(entry.value, country) }
		}
		const dates = entry.kind === 'dueBeforeIssue' || entry.kind === 'issueInFuture' || entry.kind === 'periodReversed'
		const shown = (value: string | null): string => (value === null ? '' : dates ? format.date(value) : value)
		return { label: kind.label(whose), text: kind.text(shown(entry.value), shown(entry.other)) }
	})
}
