// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Decides what the order view says: which fields of an order are shown in which group and under
// which name. An order has no term numbers: EN 16931 describes invoices only.

import type { Order } from '../core/order/model.ts'
import type { Format } from './formatting.ts'
import type { InvoiceTexts } from './invoice-texts.ts'
import { createSharedFields, type AllowanceRow, type Field, type LineRow, type TotalRow, type VatRow } from './shared-fields.ts'

export interface OrderPresenter {
	/** "Bestellung", "Bestellantwort" and so on, from the type code. Null for a code without a name here. */
	typeLabel(order: Order): string | null
	/** What a reader looks for first: date, validity, requested delivery, total. */
	keyFacts(order: Order): Field[]
	detailFields(order: Order): Field[]
	deliveryFields(order: Order): Field[]
	termsFields(order: Order): Field[]
	lineRows(order: Order): LineRow[]
	allowanceRows(order: Order): AllowanceRow[]
	vatRows(order: Order): VatRow[]
	totalRows(order: Order): TotalRow[]
}

export function createOrderPresenter(texts: InvoiceTexts, format: Format): OrderPresenter {
	const shared = createSharedFields(texts, format)
	const { add, money, date, label } = shared

	return {
		typeLabel: (order) => (order.typeCode === null ? null : (texts.orderTypeCodes[order.typeCode] ?? null)),

		keyFacts(order) {
			const fields: Field[] = []
			add(fields, 'orderDate', '', date(order.issueDate))
			add(fields, 'validUntil', '', date(order.validUntil))
			add(fields, 'requestedDelivery', '', order.delivery?.period ? format.period(order.delivery.period) : null)
			add(fields, 'orderTotal', '', money(order.totals.due ?? order.totals.gross))
			return fields
		},

		detailFields(order) {
			const fields: Field[] = []
			add(fields, 'customerReference', '', order.customerReference)
			add(fields, 'sellerOrderReference', '', order.salesOrderReference)
			add(fields, 'quotationReference', '', order.quotationReference)
			add(fields, 'referencedOrder', '', order.referencedOrder)
			add(fields, 'contractReference', '', order.contractReference)
			add(fields, 'projectReference', '', order.projectReference)
			add(fields, 'originatorReference', '', order.originatorReference)
			add(fields, 'buyerAccountingReference', '', order.buyerAccountingReference)
			add(fields, 'currency', '', order.currency)
			return fields
		},

		deliveryFields(order) {
			const delivery = order.delivery
			const fields: Field[] = []
			if (delivery) {
				add(fields, 'deliveryName', '', delivery.name)
				add(fields, 'deliveryLocation', '', delivery.locationId ? format.identifier(delivery.locationId) : null)
				add(fields, 'deliveryAddress', '', delivery.address ? format.addressLines(delivery.address).join(', ') : null)
				add(fields, 'requestedDelivery', '', delivery.period ? format.period(delivery.period) : null)
			}
			add(fields, 'deliveryTerms', '', order.deliveryTerms)
			return fields
		},

		termsFields(order) {
			const fields: Field[] = []
			add(fields, 'paymentTerms', '', order.paymentTerms)
			return fields
		},

		lineRows(order) {
			return order.lines.map((line) => {
				const details = shared.itemFields(line, false)
				add(details, 'lineDelivery', '', line.deliveryPeriod ? format.period(line.deliveryPeriod) : null)
				add(
					details,
					'partialDelivery',
					'',
					line.partialDelivery === null ? null : label(line.partialDelivery ? 'allowed' : 'notAllowed'),
				)
				add(details, 'lineAccountingReference', '', line.accountingReference)
				add(details, 'lineNote', '', line.note)
				return shared.lineRow(line, details, false)
			})
		},

		allowanceRows: (order) => shared.allowanceRows(order.allowancesCharges, false),
		vatRows: (order) => shared.vatRows(order.vatBreakdown),
		totalRows: (order) => shared.totalRows(order.totals, false, 'orderPayable'),
	}
}
