// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// An order, independent of the XML syntax it arrived in: the UBL order of Peppol BIS, which shop
// and ERP systems embed in their quotation and order PDFs, and the Cross Industry Order (Order-X).
// It is built from the same parts as an invoice (../invoice/model.ts). Values are kept as written
// in the file; dates are brought to the form YYYY-MM-DD.

import type {
	Address,
	AllowanceCharge,
	Attachment,
	Identifier,
	LineItem,
	Note,
	Party,
	Period,
	Quantity,
	Totals,
	VatBreakdown,
} from '../invoice/model.ts'

export interface OrderDelivery {
	name: string | null
	locationId: Identifier | null
	address: Address | null
	/**
	 * When the delivery is asked for, or in a response and an agreement, when it is promised.
	 * A single day is a period that starts and ends on it.
	 */
	period: Period | null
}

export interface OrderLine extends LineItem {
	deliveryPeriod: Period | null
	/** Whether the line may be delivered in parts. Null when the order does not say. */
	partialDelivery: boolean | null
	/** In a change or a response: what happened to the line (UNCL 1229). */
	statusCode: string | null
	/** In a response: the line of the order that this line answers. */
	orderLineReference: string | null
	/** In a response: the quantity that will be delivered later. */
	backorderQuantity: Quantity | null
	/** In a response: the item the seller will deliver in place of the one ordered. */
	substitute: { name: string | null; sellerItemId: string | null } | null
}

/** The documents that are built like an order. */
export type OrderKind = 'order' | 'orderChange' | 'orderResponse' | 'orderAgreement' | 'orderCancellation'

export interface Order {
	kind: OrderKind
	number: string | null
	issueDate: string | null
	/** UNTDID 1001: 220 order, 230 order change, 231 order response, and others. */
	typeCode: string | null
	currency: string | null
	/** In a response: what the seller answers (UNCL 4343). */
	responseCode: string | null
	/** In a change: the running number of the change. */
	sequence: string | null
	/** Until when the order, or the offer it stands for, holds. */
	validUntil: string | null
	customerReference: string | null
	salesOrderReference: string | null
	quotationReference: string | null
	contractReference: string | null
	projectReference: string | null
	/** The order this document refers to: the one it changes or answers. */
	referencedOrder: string | null
	/** The requisition or other document on the buyer's side that led to the order. */
	originatorReference: string | null
	buyerAccountingReference: string | null
	notes: Note[]
	seller: Party | null
	buyer: Party | null
	/** The unit on the buyer's side that needs the goods. */
	originator: Party | null
	/** Who is to receive the invoice, when that is not the buyer. */
	invoicee: Party | null
	delivery: OrderDelivery | null
	deliveryTerms: string | null
	paymentTerms: string | null
	allowancesCharges: AllowanceCharge[]
	totals: Totals
	vatBreakdown: VatBreakdown[]
	attachments: Attachment[]
	lines: OrderLine[]
}
