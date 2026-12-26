// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import type { Detection } from '../detect.ts'
import { parseCioOrder } from './cio.ts'
import type { Order } from './model.ts'
import { parseUblOrder } from './ubl.ts'

export type * from './model.ts'

/** The document as an order, or null when it is of a type that has no reader yet. */
export function parseOrder(document: Document, detection: Detection): Order | null {
	// Order, order change and order response of Order-X are built alike.
	if (detection.syntax === 'cio') return parseCioOrder(document)
	if (detection.syntax === 'ubl' && detection.kind === 'order') return parseUblOrder(document)
	return null
}
