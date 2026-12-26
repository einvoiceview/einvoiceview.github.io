// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads a document in the UN/CEFACT Cross Industry Order syntax: Order-X. An order, an order
// change and an order response are built alike; the type code says which one a document is.

import { amount, child, children, descend, identifier, present, textAt } from '../invoice/dom.ts'
import {
	AGREEMENT,
	allowanceCharge,
	attachment,
	date,
	DELIVERY,
	DOCUMENT_ID,
	HEADER,
	LINE,
	LINE_DELIVERY,
	lineItem,
	notes,
	party,
	postalAddress,
	SETTLEMENT,
	startEnd,
	SUMMATION,
	totals,
	TRANSACTION,
	vatBreakdown,
	type Money,
} from '../invoice/cii.ts'
import type { Period } from '../invoice/model.ts'
import type { Order, OrderKind, OrderLine } from './model.ts'

// The type code (UNTDID 1001) says what a Cross Industry Order is.
const KINDS: Record<string, OrderKind> = { '230': 'orderChange', '231': 'orderResponse' }

// An order asks for a quantity, an order response agrees to one.
const QUANTITY = ['RequestedQuantity', 'AgreedQuantity']
const DELIVERY_EVENT = ['RequestedDeliverySupplyChainEvent', 'ActualDeliverySupplyChainEvent']

// When a delivery is asked for: a period, or a single day.
function deliveryPeriod(parent: Element | null): Period | null {
	const event = child(parent, DELIVERY_EVENT)
	const range = startEnd(child(event, 'OccurrenceSpecifiedPeriod'))
	if (range) return range
	const day = date(child(event, 'OccurrenceDateTime'))
	return day === null ? null : { start: day, end: day }
}

export function parseCioOrder(document: Document): Order {
	const root = document.documentElement
	const header = child(root, HEADER)
	const transaction = child(root, TRANSACTION)
	const agreement = child(transaction, AGREEMENT)
	const delivery = child(transaction, DELIVERY)
	const settlement = child(transaction, SETTLEMENT)

	const currency = textAt(settlement, 'OrderCurrencyCode')
	const money: Money = (element) => amount(element, currency)

	const shipTo = child(delivery, 'ShipToTradeParty')
	const deliveryName = textAt(shipTo, 'Name')
	const deliveryId = identifier(child(shipTo, 'GlobalID')) ?? identifier(child(shipTo, 'ID'))
	const deliveryAddress = postalAddress(child(shipTo, 'PostalTradeAddress'))
	const requested = deliveryPeriod(delivery)

	const terms = child(agreement, 'ApplicableTradeDeliveryTerms')
	const deliveryTerms = [textAt(terms, 'DeliveryTypeCode'), textAt(terms, 'Description')].filter(present).join(', ')
	const paymentTerms = children(settlement, 'SpecifiedTradePaymentTerms')
		.map((entry) => textAt(entry, 'Description'))
		.filter(present)

	const lines: OrderLine[] = children(transaction, LINE).map((item) => {
		const lineDelivery = child(item, LINE_DELIVERY)
		const partial = textAt(lineDelivery, 'PartialDeliveryAllowedIndicator', 'Indicator')
		return {
			...lineItem(item, money, QUANTITY),
			deliveryPeriod: deliveryPeriod(lineDelivery),
			partialDelivery: partial === null ? null : partial === 'true',
			statusCode: textAt(item, 'AssociatedDocumentLineDocument', 'LineStatusCode'),
			orderLineReference: null,
			backorderQuantity: null,
			substitute: null,
		}
	})

	const typeCode = textAt(header, 'TypeCode')

	return {
		kind: (typeCode === null ? undefined : KINDS[typeCode]) ?? 'order',
		number: textAt(header, 'ID'),
		issueDate: date(child(header, 'IssueDateTime')),
		typeCode,
		currency,
		responseCode: null,
		sequence: null,
		validUntil: date(descend(header, 'EffectiveSpecifiedPeriod', 'EndDateTime')),
		customerReference: textAt(agreement, 'BuyerReference'),
		salesOrderReference: textAt(agreement, 'SellerOrderReferencedDocument', DOCUMENT_ID),
		quotationReference: textAt(agreement, 'QuotationReferencedDocument', DOCUMENT_ID),
		contractReference: textAt(agreement, 'ContractReferencedDocument', DOCUMENT_ID),
		projectReference: textAt(agreement, 'SpecifiedProcuringProject', 'ID'),
		referencedOrder: textAt(agreement, 'BuyerOrderReferencedDocument', DOCUMENT_ID),
		originatorReference: textAt(agreement, 'RequisitionReferencedDocument', DOCUMENT_ID),
		buyerAccountingReference: textAt(settlement, 'ReceivableSpecifiedTradeAccountingAccount', 'ID'),
		notes: notes(header),
		seller: party(child(agreement, 'SellerTradeParty')),
		buyer: party(child(agreement, 'BuyerTradeParty')),
		originator: party(child(agreement, 'BuyerRequisitionerTradeParty')),
		invoicee: party(child(settlement, 'InvoiceeTradeParty')),
		delivery:
			deliveryName === null && deliveryId === null && deliveryAddress === null && requested === null
				? null
				: { name: deliveryName, locationId: deliveryId, address: deliveryAddress, period: requested },
		deliveryTerms: deliveryTerms === '' ? null : deliveryTerms,
		paymentTerms: paymentTerms.length > 0 ? paymentTerms.join('\n') : null,
		allowancesCharges: children(settlement, 'SpecifiedTradeAllowanceCharge').map((entry) =>
			allowanceCharge(entry, money),
		),
		totals: totals(child(settlement, SUMMATION), money, currency, null),
		vatBreakdown: vatBreakdown(settlement, money),
		attachments: children(agreement, 'AdditionalReferencedDocument').map(attachment),
		lines,
	}
}
