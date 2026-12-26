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
	Totals,
	VatBreakdown,
} from '../invoice/model.ts'

export interface OrderDelivery {
	name: string | null
	locationId: Identifier | null
	address: Address | null
	/** When the delivery is asked for. A single day is a period that starts and ends on it. */
	period: Period | null
}

export interface OrderLine extends LineItem {
	deliveryPeriod: Period | null
	/** Whether the line may be delivered in parts. Null when the order does not say. */
	partialDelivery: boolean | null
}

export interface Order {
	number: string | null
	issueDate: string | null
	/** UNTDID 1001: 220 order, 230 order change, 231 order response, and others. */
	typeCode: string | null
	currency: string | null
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
