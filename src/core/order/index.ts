// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import type { Detection } from '../detect.ts'
import { parseCioOrder } from './cio.ts'
import type { Order, OrderKind } from './model.ts'
import { parseUblOrder } from './ubl.ts'

export type * from './model.ts'

const UBL_KINDS: readonly string[] = ['order', 'orderChange', 'orderResponse', 'orderAgreement', 'orderCancellation']

/** The document as an order or one of the documents built like it, or null for any other. */
export function parseOrder(document: Document, detection: Detection): Order | null {
	// Order, order change and order response of Order-X are built alike.
	if (detection.syntax === 'cio') return parseCioOrder(document)
	if (detection.syntax === 'ubl' && UBL_KINDS.includes(detection.kind)) {
		return parseUblOrder(document, detection.kind as OrderKind)
	}
	return null
}
