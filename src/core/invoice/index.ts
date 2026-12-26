// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import type { Detection } from '../detect.ts'
import { parseCiiInvoice } from './cii.ts'
import type { Invoice } from './model.ts'
import { parseUblInvoice } from './ubl.ts'

export type * from './model.ts'

/** The document as an invoice, or null when it is of a type that has no reader yet. */
export function parseInvoice(document: Document, detection: Detection): Invoice | null {
	if (detection.kind !== 'invoice' && detection.kind !== 'creditNote') return null
	if (detection.syntax === 'cii' || detection.syntax === 'zugferd1') return parseCiiInvoice(document)
	if (detection.syntax === 'ubl') return parseUblInvoice(document)
	return null
}
