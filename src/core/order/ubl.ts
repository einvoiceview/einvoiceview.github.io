// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads the order documents of the UBL 2 syntax, as Peppol BIS defines them: the order itself and
// the documents that are built like it. An order change repeats the order with what is new, an
// order response answers it line by line, an order agreement states what was agreed, an order
// cancellation only names the order it withdraws. Where they name the same thing differently,
// the names are given as alternatives.

import { amount, child, children, descend, identifier, isoDate, present, quantity, textAt } from '../invoice/dom.ts'
import {
	allowanceCharge,
	attachment,
	lineItem,
	notes,
	party,
	postalAddress,
	startEnd,
	taxTotals,
	type Money,
} from '../invoice/ubl.ts'
import type { Order, OrderKind, OrderLine } from './model.ts'

// asked for in an order, promised in a response
const DELIVERY_PERIOD = ['RequestedDeliveryPeriod', 'PromisedDeliveryPeriod']
// anticipated in an order, agreed in an order agreement
const MONETARY_TOTAL = ['AnticipatedMonetaryTotal', 'LegalMonetaryTotal']

function flag(value: string | null): boolean | null {
	return value === null ? null : value === 'true'
}

export function parseUblOrder(document: Document, kind: OrderKind): Order {
	const root = document.documentElement
	const currency = textAt(root, 'DocumentCurrencyCode')
	const money: Money = (element) => amount(element, currency)

	const tax = taxTotals(root, money, currency, null)
	const monetary = child(root, MONETARY_TOTAL)

	const delivery = child(root, 'Delivery')
	const location = child(delivery, 'DeliveryLocation')
	const deliveryName = textAt(delivery, 'DeliveryParty', 'PartyName', 'Name') ?? textAt(location, 'Name')
	const deliveryId = identifier(child(location, 'ID'))
	const deliveryAddress = postalAddress(child(location, 'Address'))
	const deliveryPeriod = startEnd(child(delivery, DELIVERY_PERIOD))

	const terms = child(root, 'DeliveryTerms')
	const deliveryTerms = [textAt(terms, 'ID'), textAt(terms, 'SpecialTerms'), textAt(terms, 'DeliveryLocation', 'ID')]
		.filter(present)
		.join(', ')
	const paymentTerms = children(root, 'PaymentTerms')
		.map((entry) => textAt(entry, 'Note'))
		.filter(present)

	// a cancellation says why in an element of its own
	const cancellation = textAt(root, 'CancellationNote')

	const lines: OrderLine[] = children(root, 'OrderLine').map((line) => {
		// the item, quantity and price of an order line sit one level down
		const item = child(line, 'LineItem') ?? line
		const substitute = child(line, 'SellerSubstitutedLineItem')
		return {
			...lineItem(item, money, 'Quantity', textAt(line, 'Note') ?? textAt(item, 'Note')),
			deliveryPeriod: startEnd(descend(item, 'Delivery', DELIVERY_PERIOD)),
			partialDelivery: flag(textAt(item, 'PartialDeliveryIndicator')),
			statusCode: textAt(item, 'LineStatusCode'),
			orderLineReference: textAt(line, 'OrderLineReference', 'LineID'),
			backorderQuantity: quantity(child(item, 'MaximumBackorderQuantity')),
			substitute: substitute
				? {
						name: textAt(substitute, 'Item', 'Name'),
						sellerItemId: textAt(substitute, 'Item', 'SellersItemIdentification', 'ID'),
					}
				: null,
		}
	})

	return {
		kind,
		number: textAt(root, 'ID'),
		issueDate: isoDate(textAt(root, 'IssueDate')),
		typeCode: textAt(root, 'OrderTypeCode'),
		currency,
		responseCode: textAt(root, 'OrderResponseCode'),
		sequence: textAt(root, 'SequenceNumberID'),
		validUntil: isoDate(textAt(root, 'ValidityPeriod', 'EndDate')),
		customerReference: textAt(root, 'CustomerReference'),
		salesOrderReference: textAt(root, 'SalesOrderID'),
		quotationReference: textAt(root, 'QuotationDocumentReference', 'ID'),
		contractReference: textAt(root, 'Contract', 'ID'),
		projectReference: textAt(root, 'ProjectReference', 'ID'),
		// a change, a response and a cancellation name their order; an order may name an earlier one
		referencedOrder: textAt(root, 'OrderReference', 'ID') ?? textAt(root, 'OrderDocumentReference', 'ID'),
		originatorReference: textAt(root, 'OriginatorDocumentReference', 'ID'),
		buyerAccountingReference: textAt(root, 'AccountingCost'),
		notes: cancellation === null ? notes(root) : [...notes(root), { subject: null, text: cancellation }],
		seller: party(descend(root, 'SellerSupplierParty', 'Party')),
		buyer: party(descend(root, 'BuyerCustomerParty', 'Party')),
		originator: party(descend(root, 'OriginatorCustomerParty', 'Party')),
		invoicee: party(descend(root, 'AccountingCustomerParty', 'Party')),
		delivery:
			deliveryName === null && deliveryId === null && deliveryAddress === null && deliveryPeriod === null
				? null
				: { name: deliveryName, locationId: deliveryId, address: deliveryAddress, period: deliveryPeriod },
		deliveryTerms: deliveryTerms === '' ? null : deliveryTerms,
		paymentTerms: paymentTerms.length > 0 ? paymentTerms.join('\n') : null,
		allowancesCharges: children(root, 'AllowanceCharge').map((entry) => allowanceCharge(entry, money)),
		totals: {
			lineNet: money(child(monetary, 'LineExtensionAmount')),
			allowances: money(child(monetary, 'AllowanceTotalAmount')),
			charges: money(child(monetary, 'ChargeTotalAmount')),
			net: money(child(monetary, 'TaxExclusiveAmount')),
			vat: tax.vat,
			vatInTaxCurrency: null,
			gross: money(child(monetary, 'TaxInclusiveAmount')),
			paid: money(child(monetary, 'PrepaidAmount')),
			rounding: money(child(monetary, 'PayableRoundingAmount')),
			due: money(child(monetary, 'PayableAmount')),
		},
		vatBreakdown: tax.breakdown,
		attachments: children(root, 'AdditionalDocumentReference').map(attachment),
		lines,
	}
}
