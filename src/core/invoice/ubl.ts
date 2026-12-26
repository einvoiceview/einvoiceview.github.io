// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads an invoice or a credit note in the UBL 2 syntax: XRechnung in UBL and Peppol BIS Billing.
// A credit note is built like an invoice; the few elements it names differently are given as
// alternatives.
//
// A UBL order is built from the same parts. The functions that read a part are exported for its
// reader.

import {
	address,
	amount,
	attribute,
	child,
	children,
	descend,
	identifier,
	isoDate,
	period,
	present,
	quantity,
	text,
	textAt,
	type Name,
} from './dom.ts'
import type {
	Address,
	AllowanceCharge,
	Amount,
	Attachment,
	Identifier,
	Invoice,
	InvoiceLine,
	ItemInfo,
	LineItem,
	Note,
	Party,
	Period,
	VatBreakdown,
} from './model.ts'

const LINE = ['InvoiceLine', 'CreditNoteLine']
const LINE_QUANTITY = ['InvoicedQuantity', 'CreditedQuantity']
const TYPE_CODE = ['InvoiceTypeCode', 'CreditNoteTypeCode']

// Type codes of a referenced document (UNTDID 1001) that decide what the reference means.
const TYPE_TENDER = '50'
const TYPE_INVOICED_OBJECT = '130'

// The identifier of a party that is its SEPA creditor identifier, not an identifier of the party.
const SEPA_SCHEME = 'SEPA'

/** Turns an amount element into an amount; without a currency of its own, in the document's. */
export type Money = (element: Element | null) => Amount | null

export function postalAddress(element: Element | null): Address | null {
	return address(
		[
			textAt(element, 'StreetName'),
			textAt(element, 'AdditionalStreetName'),
			textAt(element, 'AddressLine', 'Line'),
		],
		textAt(element, 'CityName'),
		textAt(element, 'PostalZone'),
		textAt(element, 'CountrySubentity'),
		textAt(element, 'Country', 'IdentificationCode'),
	)
}

/** A period given as StartDate and EndDate. */
export function startEnd(element: Element | null): Period | null {
	return period(isoDate(textAt(element, 'StartDate')), isoDate(textAt(element, 'EndDate')))
}

function partyIdentifiers(element: Element | null): Identifier[] {
	return children(element, 'PartyIdentification')
		.map((entry) => identifier(child(entry, 'ID')))
		.filter(present)
}

export function party(element: Element | null): Party | null {
	if (!element) return null
	const legal = child(element, 'PartyLegalEntity')
	const contact = child(element, 'Contact')
	const taxSchemes = children(element, 'PartyTaxScheme')
	const isVat = (scheme: Element): boolean => textAt(scheme, 'TaxScheme', 'ID')?.toUpperCase() === 'VAT'
	const registrationName = textAt(legal, 'RegistrationName')
	const partyName = textAt(element, 'PartyName', 'Name')
	return {
		// the registered name is the party's name; without it, the name the party trades under
		name: registrationName ?? partyName,
		tradingName: registrationName === null ? null : partyName,
		identifiers: partyIdentifiers(element).filter((id) => id.scheme !== SEPA_SCHEME),
		legalRegistration: identifier(child(legal, 'CompanyID')),
		vatId: textAt(taxSchemes.find(isVat), 'CompanyID'),
		taxRegistration: textAt(
			taxSchemes.find((scheme) => !isVat(scheme)),
			'CompanyID',
		),
		legalInfo: textAt(legal, 'CompanyLegalForm'),
		electronicAddress: identifier(child(element, 'EndpointID')),
		address: postalAddress(child(element, 'PostalAddress')),
		contact: contact
			? {
					name: textAt(contact, 'Name'),
					phone: textAt(contact, 'Telephone'),
					email: textAt(contact, 'ElectronicMail'),
				}
			: null,
	}
}

// UBL has no element for the subject of a note. XRechnung writes it in front: "#ADU#text".
function note(raw: string): Note {
	const match = /^#([A-Za-z0-9]{2,3})#([\s\S]*)$/.exec(raw)
	return match ? { subject: match[1]!, text: match[2]!.trim() } : { subject: null, text: raw }
}

export function notes(parent: Element | null): Note[] {
	return children(parent, 'Note')
		.map((entry) => text(entry))
		.filter(present)
		.map(note)
}

export function allowanceCharge(element: Element, money: Money): AllowanceCharge {
	const tax = child(element, 'TaxCategory')
	return {
		charge: textAt(element, 'ChargeIndicator') === 'true',
		amount: money(child(element, 'Amount')),
		baseAmount: money(child(element, 'BaseAmount')),
		percentage: textAt(element, 'MultiplierFactorNumeric'),
		reason: textAt(element, 'AllowanceChargeReason'),
		reasonCode: textAt(element, 'AllowanceChargeReasonCode'),
		vatCategory: textAt(tax, 'ID'),
		vatRate: textAt(tax, 'Percent'),
	}
}

export function attachment(reference: Element): Attachment {
	const file = descend(reference, 'Attachment', 'EmbeddedDocumentBinaryObject')
	return {
		reference: textAt(reference, 'ID'),
		description: textAt(reference, 'DocumentDescription'),
		uri: textAt(reference, 'Attachment', 'ExternalReference', 'URI'),
		fileName: attribute(file, 'filename'),
		mimeType: attribute(file, 'mimeCode'),
		content: text(file),
	}
}

/** The tax totals of a document: the VAT amount per currency and the breakdown by category. */
export function taxTotals(root: Element, money: Money, currency: string | null, taxCurrency: string | null) {
	// One tax total in the document currency, a second one in the tax currency if that differs.
	const all = children(root, 'TaxTotal')
	const amountIn = (code: string | null): Element | null =>
		all.map((total) => child(total, 'TaxAmount')).find((value) => attribute(value, 'currencyID') === code) ?? null
	const separateTaxCurrency = taxCurrency !== null && taxCurrency !== currency
	const withBreakdown = all.find((total) => child(total, 'TaxSubtotal') !== null) ?? null
	const breakdown: VatBreakdown[] = children(withBreakdown, 'TaxSubtotal').map((subtotal) => {
		const category = child(subtotal, 'TaxCategory')
		return {
			taxableAmount: money(child(subtotal, 'TaxableAmount')),
			taxAmount: money(child(subtotal, 'TaxAmount')),
			category: textAt(category, 'ID'),
			rate: textAt(category, 'Percent'),
			exemptionReason: textAt(category, 'TaxExemptionReason'),
			exemptionReasonCode: textAt(category, 'TaxExemptionReasonCode'),
		}
	})
	return {
		vat: money(
			separateTaxCurrency ? amountIn(currency) : (all.map((total) => child(total, 'TaxAmount')).find(present) ?? null),
		),
		vatInTaxCurrency: separateTaxCurrency ? money(amountIn(taxCurrency)) : null,
		breakdown,
	}
}

/** What a document says about an item: its names, numbers, classification, origin and VAT. */
export function itemInfo(item: Element | null): ItemInfo {
	const tax = child(item, 'ClassifiedTaxCategory')
	return {
		vatCategory: textAt(tax, 'ID'),
		vatRate: textAt(tax, 'Percent'),
		name: textAt(item, 'Name'),
		description: textAt(item, 'Description'),
		sellerItemId: textAt(item, 'SellersItemIdentification', 'ID'),
		buyerItemId: textAt(item, 'BuyersItemIdentification', 'ID'),
		standardItemId: identifier(descend(item, 'StandardItemIdentification', 'ID')),
		classifications: children(item, 'CommodityClassification')
			.map((classification) => identifier(child(classification, 'ItemClassificationCode'), 'listID'))
			.filter(present),
		originCountry: textAt(item, 'OriginCountry', 'IdentificationCode'),
		attributes: children(item, 'AdditionalItemProperty')
			.map((property) => ({ name: textAt(property, 'Name') ?? '', value: textAt(property, 'Value') ?? '' }))
			.filter((entry) => entry.name !== '' || entry.value !== ''),
	}
}

/**
 * The item, price and amount of a line. `line` is the element that holds them: the invoice line
 * itself, or the LineItem inside an order line. The quantity is named differently in each.
 */
export function lineItem(line: Element, money: Money, quantityName: Name, lineNote: string | null): LineItem {
	const price = child(line, 'Price')
	const priceAllowance = child(price, 'AllowanceCharge')
	return {
		id: textAt(line, 'ID'),
		note: lineNote,
		quantity: quantity(child(line, quantityName)),
		netAmount: money(child(line, 'LineExtensionAmount')),
		accountingReference: textAt(line, 'AccountingCost'),
		allowancesCharges: children(line, 'AllowanceCharge').map((entry) => allowanceCharge(entry, money)),
		netPrice: money(child(price, 'PriceAmount')),
		priceDiscount: money(child(priceAllowance, 'Amount')),
		grossPrice: money(child(priceAllowance, 'BaseAmount')),
		priceBaseQuantity: quantity(child(price, 'BaseQuantity')),
		...itemInfo(child(line, 'Item')),
	}
}

export function parseUblInvoice(document: Document): Invoice {
	const root = document.documentElement
	const currency = textAt(root, 'DocumentCurrencyCode')
	const taxCurrency = textAt(root, 'TaxCurrencyCode')
	const money: Money = (element) => amount(element, currency)

	const supplier = descend(root, 'AccountingSupplierParty', 'Party')
	const payeeParty = child(root, 'PayeeParty')
	const creditorId =
		[...partyIdentifiers(supplier), ...partyIdentifiers(payeeParty)].find((id) => id.scheme === SEPA_SCHEME)
			?.value ?? null

	// References to other documents, told apart by their type code.
	const references = children(root, 'AdditionalDocumentReference')
	const invoicedObject =
		references.find((reference) => textAt(reference, 'DocumentTypeCode') === TYPE_INVOICED_OBJECT) ?? null

	const means = children(root, 'PaymentMeans')
	const firstOf = (...path: string[]): string | null => {
		for (const entry of means) {
			const value = textAt(entry, ...path)
			if (value !== null) return value
		}
		return null
	}
	const meansCode = means.map((entry) => child(entry, 'PaymentMeansCode')).find(present) ?? null
	const termsText = children(root, 'PaymentTerms')
		.map((entry) => textAt(entry, 'Note'))
		.filter(present)

	const tax = taxTotals(root, money, currency, taxCurrency)
	const monetary = child(root, 'LegalMonetaryTotal')
	const invoicePeriod = child(root, 'InvoicePeriod')
	const delivery = child(root, 'Delivery')
	const location = child(delivery, 'DeliveryLocation')
	const deliveryName = textAt(delivery, 'DeliveryParty', 'PartyName', 'Name')
	const deliveryId = identifier(child(location, 'ID'))
	const deliveryDate = isoDate(textAt(delivery, 'ActualDeliveryDate'))
	const deliveryAddress = postalAddress(child(location, 'Address'))

	const lines: InvoiceLine[] = children(root, LINE).map((line) => {
		const object = children(line, 'DocumentReference').find(
			(reference) => textAt(reference, 'DocumentTypeCode') === TYPE_INVOICED_OBJECT,
		)
		return {
			...lineItem(line, money, LINE_QUANTITY, textAt(line, 'Note')),
			objectId: identifier(child(object, 'ID')),
			orderLineReference: textAt(line, 'OrderLineReference', 'LineID'),
			period: startEnd(child(line, 'InvoicePeriod')),
		}
	})

	return {
		number: textAt(root, 'ID'),
		issueDate: isoDate(textAt(root, 'IssueDate')),
		typeCode: textAt(root, TYPE_CODE),
		currency,
		taxCurrency,
		taxPointDate: isoDate(textAt(root, 'TaxPointDate')),
		taxPointDateCode: textAt(invoicePeriod, 'DescriptionCode'),
		buyerReference: textAt(root, 'BuyerReference'),
		projectReference: textAt(root, 'ProjectReference', 'ID'),
		contractReference: textAt(root, 'ContractDocumentReference', 'ID'),
		purchaseOrderReference: textAt(root, 'OrderReference', 'ID'),
		salesOrderReference: textAt(root, 'OrderReference', 'SalesOrderID'),
		receivingAdviceReference: textAt(root, 'ReceiptDocumentReference', 'ID'),
		despatchAdviceReference: textAt(root, 'DespatchDocumentReference', 'ID'),
		tenderReference: textAt(root, 'OriginatorDocumentReference', 'ID'),
		objectReference: identifier(child(invoicedObject, 'ID')),
		buyerAccountingReference: textAt(root, 'AccountingCost'),
		notes: notes(root),
		precedingInvoices: children(root, 'BillingReference')
			.map((reference) => {
				const invoice = child(reference, 'InvoiceDocumentReference')
				return { number: textAt(invoice, 'ID') ?? '', date: isoDate(textAt(invoice, 'IssueDate')) }
			})
			.filter((reference) => reference.number !== ''),
		seller: party(supplier),
		buyer: party(descend(root, 'AccountingCustomerParty', 'Party')),
		payee: party(payeeParty),
		taxRepresentative: party(child(root, 'TaxRepresentativeParty')),
		delivery:
			deliveryName === null && deliveryId === null && deliveryDate === null && deliveryAddress === null
				? null
				: { name: deliveryName, locationId: deliveryId, date: deliveryDate, address: deliveryAddress },
		period: startEnd(invoicePeriod),
		payment: {
			meansCode: text(meansCode),
			meansText: attribute(meansCode, 'name'),
			remittance: firstOf('PaymentID'),
			creditTransfers: means
				.map((entry) => {
					const account = child(entry, 'PayeeFinancialAccount')
					return {
						account: textAt(account, 'ID'),
						accountName: textAt(account, 'Name'),
						bic: textAt(account, 'FinancialInstitutionBranch', 'ID'),
					}
				})
				.filter(
					(transfer) => transfer.account !== null || transfer.accountName !== null || transfer.bic !== null,
				),
			cardNumber: firstOf('CardAccount', 'PrimaryAccountNumberID'),
			cardHolder: firstOf('CardAccount', 'HolderName'),
			mandate: firstOf('PaymentMandate', 'ID'),
			creditorId,
			debitedAccount: firstOf('PaymentMandate', 'PayerFinancialAccount', 'ID'),
			terms: termsText.length > 0 ? termsText.join('\n') : null,
			// an invoice states the due date at the top, a credit note with the means of payment
			dueDate: isoDate(textAt(root, 'DueDate') ?? firstOf('PaymentDueDate')),
		},
		allowancesCharges: children(root, 'AllowanceCharge').map((entry) => allowanceCharge(entry, money)),
		totals: {
			lineNet: money(child(monetary, 'LineExtensionAmount')),
			allowances: money(child(monetary, 'AllowanceTotalAmount')),
			charges: money(child(monetary, 'ChargeTotalAmount')),
			net: money(child(monetary, 'TaxExclusiveAmount')),
			vat: tax.vat,
			vatInTaxCurrency: tax.vatInTaxCurrency,
			gross: money(child(monetary, 'TaxInclusiveAmount')),
			paid: money(child(monetary, 'PrepaidAmount')),
			rounding: money(child(monetary, 'PayableRoundingAmount')),
			due: money(child(monetary, 'PayableAmount')),
		},
		vatBreakdown: tax.breakdown,
		attachments: references
			.filter((reference) => {
				const type = textAt(reference, 'DocumentTypeCode')
				return type !== TYPE_TENDER && type !== TYPE_INVOICED_OBJECT
			})
			.map(attachment),
		lines,
	}
}
