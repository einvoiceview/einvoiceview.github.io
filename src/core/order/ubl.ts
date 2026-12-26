// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads an order in the UBL 2 syntax, as Peppol BIS Ordering defines it.

import { amount, child, children, descend, identifier, isoDate, present, textAt } from '../invoice/dom.ts'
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
import type { Order, OrderLine } from './model.ts'

function flag(value: string | null): boolean | null {
	return value === null ? null : value === 'true'
}

export function parseUblOrder(document: Document): Order {
	const root = document.documentElement
	const currency = textAt(root, 'DocumentCurrencyCode')
	const money: Money = (element) => amount(element, currency)

	const tax = taxTotals(root, money, currency, null)
	const monetary = child(root, 'AnticipatedMonetaryTotal')

	const delivery = child(root, 'Delivery')
	const location = child(delivery, 'DeliveryLocation')
	const deliveryName = textAt(delivery, 'DeliveryParty', 'PartyName', 'Name') ?? textAt(location, 'Name')
	const deliveryId = identifier(child(location, 'ID'))
	const deliveryAddress = postalAddress(child(location, 'Address'))
	const deliveryPeriod = startEnd(child(delivery, 'RequestedDeliveryPeriod'))

	const terms = child(root, 'DeliveryTerms')
	const deliveryTerms = [textAt(terms, 'ID'), textAt(terms, 'SpecialTerms'), textAt(terms, 'DeliveryLocation', 'ID')]
		.filter(present)
		.join(', ')
	const paymentTerms = children(root, 'PaymentTerms')
		.map((entry) => textAt(entry, 'Note'))
		.filter(present)

	const lines: OrderLine[] = children(root, 'OrderLine').map((line) => {
		// the item, quantity and price of an order line sit one level down
		const item = child(line, 'LineItem') ?? line
		return {
			...lineItem(item, money, 'Quantity', textAt(line, 'Note') ?? textAt(item, 'Note')),
			deliveryPeriod: startEnd(descend(item, 'Delivery', 'RequestedDeliveryPeriod')),
			partialDelivery: flag(textAt(item, 'PartialDeliveryIndicator')),
		}
	})

	return {
		number: textAt(root, 'ID'),
		issueDate: isoDate(textAt(root, 'IssueDate')),
		typeCode: textAt(root, 'OrderTypeCode'),
		currency,
		validUntil: isoDate(textAt(root, 'ValidityPeriod', 'EndDate')),
		customerReference: textAt(root, 'CustomerReference'),
		salesOrderReference: textAt(root, 'SalesOrderID'),
		quotationReference: textAt(root, 'QuotationDocumentReference', 'ID'),
		contractReference: textAt(root, 'Contract', 'ID'),
		projectReference: textAt(root, 'ProjectReference', 'ID'),
		referencedOrder: textAt(root, 'OrderDocumentReference', 'ID'),
		originatorReference: textAt(root, 'OriginatorDocumentReference', 'ID'),
		buyerAccountingReference: textAt(root, 'AccountingCost'),
		notes: notes(root),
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
