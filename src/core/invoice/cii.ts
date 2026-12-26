// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads an invoice in the UN/CEFACT Cross Industry Invoice syntax: ZUGFeRD 2, Factur-X and
// XRechnung in CII. ZUGFeRD 1 is an older version of the same syntax that names some of its
// groups differently; those names are given as alternatives.
//
// The Cross Industry Order (Order-X) is built from the same parts. The functions that read a
// part are exported for its reader.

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
	CreditTransfer,
	Identifier,
	Invoice,
	InvoiceLine,
	LineItem,
	Note,
	Party,
	Period,
	Totals,
	VatBreakdown,
} from './model.ts'

export const HEADER = ['ExchangedDocument', 'HeaderExchangedDocument']
export const TRANSACTION = ['SupplyChainTradeTransaction', 'SpecifiedSupplyChainTradeTransaction']
export const AGREEMENT = ['ApplicableHeaderTradeAgreement', 'ApplicableSupplyChainTradeAgreement']
export const DELIVERY = ['ApplicableHeaderTradeDelivery', 'ApplicableSupplyChainTradeDelivery']
export const SETTLEMENT = ['ApplicableHeaderTradeSettlement', 'ApplicableSupplyChainTradeSettlement']
export const SUMMATION = ['SpecifiedTradeSettlementHeaderMonetarySummation', 'SpecifiedTradeSettlementMonetarySummation']
export const LINE = 'IncludedSupplyChainTradeLineItem'
export const LINE_AGREEMENT = ['SpecifiedLineTradeAgreement', 'SpecifiedSupplyChainTradeAgreement']
export const LINE_DELIVERY = ['SpecifiedLineTradeDelivery', 'SpecifiedSupplyChainTradeDelivery']
export const LINE_SETTLEMENT = ['SpecifiedLineTradeSettlement', 'SpecifiedSupplyChainTradeSettlement']
const LINE_SUMMATION = ['SpecifiedTradeSettlementLineMonetarySummation', 'SpecifiedTradeSettlementMonetarySummation']
const TAX_RATE = ['RateApplicablePercent', 'ApplicablePercent']
export const DOCUMENT_ID = ['IssuerAssignedID', 'ID']

// Type codes of a referenced document (UNTDID 1001) that decide what the reference means.
const TYPE_TENDER = '50'
const TYPE_INVOICED_OBJECT = '130'

/** Turns an amount element into an amount in the document's currency. */
export type Money = (element: Element | null) => Amount | null

// A date sits one level down, in a DateTimeString or DateString element.
export function date(element: Element | null): string | null {
	return isoDate(text(element?.firstElementChild) ?? text(element))
}

/** A period given as StartDateTime and EndDateTime. */
export function startEnd(element: Element | null): Period | null {
	return period(date(child(element, 'StartDateTime')), date(child(element, 'EndDateTime')))
}

export function postalAddress(element: Element | null): Address | null {
	return address(
		[textAt(element, 'LineOne'), textAt(element, 'LineTwo'), textAt(element, 'LineThree')],
		textAt(element, 'CityName'),
		textAt(element, 'PostcodeCode'),
		textAt(element, 'CountrySubDivisionName'),
		textAt(element, 'CountryID'),
	)
}

export function party(element: Element | null): Party | null {
	if (!element) return null
	const legal = child(element, 'SpecifiedLegalOrganization')
	const contact = child(element, 'DefinedTradeContact')
	const registrations = children(element, 'SpecifiedTaxRegistration').map((registration) => child(registration, 'ID'))
	const registered = (scheme: string): string | null =>
		text(registrations.find((id) => attribute(id, 'schemeID') === scheme))
	return {
		name: textAt(element, 'Name'),
		tradingName: textAt(legal, 'TradingBusinessName'),
		identifiers: [...children(element, 'ID'), ...children(element, 'GlobalID')]
			.map((id) => identifier(id))
			.filter(present),
		legalRegistration: identifier(child(legal, 'ID')),
		vatId: registered('VA'),
		taxRegistration: registered('FC'),
		legalInfo: textAt(element, 'Description'),
		electronicAddress: identifier(descend(element, 'URIUniversalCommunication', 'URIID')),
		address: postalAddress(child(element, 'PostalTradeAddress')),
		contact: contact
			? {
					name: textAt(contact, 'PersonName') ?? textAt(contact, 'DepartmentName'),
					phone: textAt(contact, 'TelephoneUniversalCommunication', 'CompleteNumber'),
					email: textAt(contact, 'EmailURIUniversalCommunication', 'URIID'),
				}
			: null,
	}
}

export function notes(header: Element | null): Note[] {
	return children(header, 'IncludedNote')
		.map((note) => ({ subject: textAt(note, 'SubjectCode'), text: textAt(note, 'Content') ?? '' }))
		.filter((note) => note.text !== '')
}

export function allowanceCharge(element: Element, money: Money): AllowanceCharge {
	const tax = child(element, 'CategoryTradeTax')
	return {
		charge: textAt(element, 'ChargeIndicator', 'Indicator') === 'true',
		amount: money(child(element, 'ActualAmount')),
		baseAmount: money(child(element, 'BasisAmount')),
		percentage: textAt(element, 'CalculationPercent'),
		reason: textAt(element, 'Reason'),
		reasonCode: textAt(element, 'ReasonCode'),
		vatCategory: textAt(tax, 'CategoryCode'),
		vatRate: textAt(tax, TAX_RATE),
	}
}

export function attachment(reference: Element): Attachment {
	const file = child(reference, 'AttachmentBinaryObject')
	return {
		reference: textAt(reference, DOCUMENT_ID),
		description: textAt(reference, 'Name'),
		uri: textAt(reference, 'URIID'),
		fileName: attribute(file, 'filename'),
		mimeType: attribute(file, 'mimeCode'),
		content: text(file),
	}
}

export function vatBreakdown(settlement: Element | null, money: Money): VatBreakdown[] {
	return children(settlement, 'ApplicableTradeTax').map((tax) => ({
		taxableAmount: money(child(tax, 'BasisAmount')),
		taxAmount: money(child(tax, 'CalculatedAmount')),
		category: textAt(tax, 'CategoryCode'),
		rate: textAt(tax, TAX_RATE),
		exemptionReason: textAt(tax, 'ExemptionReason'),
		exemptionReasonCode: textAt(tax, 'ExemptionReasonCode'),
	}))
}

export function totals(summation: Element | null, money: Money, currency: string | null, taxCurrency: string | null): Totals {
	// Amounts carry no currency of their own, with the tax total as the one exception.
	const taxTotals = children(summation, 'TaxTotalAmount')
	const taxTotalIn = (code: string | null): Element | null =>
		taxTotals.find((total) => attribute(total, 'currencyID') === code) ?? null
	const separateTaxCurrency = taxCurrency !== null && taxCurrency !== currency
	return {
		lineNet: money(child(summation, 'LineTotalAmount')),
		allowances: money(child(summation, 'AllowanceTotalAmount')),
		charges: money(child(summation, 'ChargeTotalAmount')),
		net: money(child(summation, 'TaxBasisTotalAmount')),
		vat: money(separateTaxCurrency ? (taxTotalIn(currency) ?? taxTotalIn(null)) : (taxTotals[0] ?? null)),
		vatInTaxCurrency: separateTaxCurrency ? money(taxTotalIn(taxCurrency)) : null,
		gross: money(child(summation, 'GrandTotalAmount')),
		paid: money(child(summation, 'TotalPrepaidAmount')),
		rounding: money(child(summation, 'RoundingAmount')),
		due: money(child(summation, 'DuePayableAmount')),
	}
}

/** The item, price and amount of a line. The quantity is named differently in invoice and order. */
export function lineItem(item: Element, money: Money, quantityName: Name): LineItem {
	const lineDocument = child(item, 'AssociatedDocumentLineDocument')
	const product = child(item, 'SpecifiedTradeProduct')
	const lineAgreement = child(item, LINE_AGREEMENT)
	const lineSettlement = child(item, LINE_SETTLEMENT)
	const grossPrice = child(lineAgreement, 'GrossPriceProductTradePrice')
	const netPrice = child(lineAgreement, 'NetPriceProductTradePrice')
	const tax = child(lineSettlement, 'ApplicableTradeTax')
	return {
		id: textAt(lineDocument, 'LineID'),
		note: textAt(lineDocument, 'IncludedNote', 'Content'),
		quantity: quantity(descend(item, LINE_DELIVERY, quantityName)),
		netAmount: money(descend(lineSettlement, LINE_SUMMATION, 'LineTotalAmount')),
		accountingReference: textAt(lineSettlement, 'ReceivableSpecifiedTradeAccountingAccount', 'ID'),
		allowancesCharges: children(lineSettlement, 'SpecifiedTradeAllowanceCharge').map((entry) =>
			allowanceCharge(entry, money),
		),
		netPrice: money(child(netPrice, 'ChargeAmount')),
		priceDiscount: money(descend(grossPrice, 'AppliedTradeAllowanceCharge', 'ActualAmount')),
		grossPrice: money(child(grossPrice, 'ChargeAmount')),
		priceBaseQuantity: quantity(child(netPrice, 'BasisQuantity')) ?? quantity(child(grossPrice, 'BasisQuantity')),
		vatCategory: textAt(tax, 'CategoryCode'),
		vatRate: textAt(tax, TAX_RATE),
		name: textAt(product, 'Name'),
		description: textAt(product, 'Description'),
		sellerItemId: textAt(product, 'SellerAssignedID'),
		buyerItemId: textAt(product, 'BuyerAssignedID'),
		standardItemId: identifier(child(product, 'GlobalID')),
		classifications: children(product, 'DesignatedProductClassification')
			.map((classification) => identifier(child(classification, 'ClassCode'), 'listID'))
			.filter(present),
		originCountry: textAt(product, 'OriginTradeCountry', 'ID'),
		attributes: children(product, 'ApplicableProductCharacteristic')
			.map((characteristic) => ({
				name: textAt(characteristic, 'Description') ?? '',
				value: textAt(characteristic, 'Value') ?? '',
			}))
			.filter((entry) => entry.name !== '' || entry.value !== ''),
	}
}

export function parseCiiInvoice(document: Document): Invoice {
	const root = document.documentElement
	const header = child(root, HEADER)
	const transaction = child(root, TRANSACTION)
	const agreement = child(transaction, AGREEMENT)
	const delivery = child(transaction, DELIVERY)
	const settlement = child(transaction, SETTLEMENT)

	const currency = textAt(settlement, 'InvoiceCurrencyCode')
	const taxCurrency = textAt(settlement, 'TaxCurrencyCode')
	const money: Money = (element) => amount(element, currency)

	// References to other documents, told apart by their type code.
	const references = children(agreement, 'AdditionalReferencedDocument')
	const referenceOfType = (type: string): Element | null =>
		references.find((reference) => textAt(reference, 'TypeCode') === type) ?? null
	const invoicedObject = referenceOfType(TYPE_INVOICED_OBJECT)
	const objectReference = textAt(invoicedObject, DOCUMENT_ID)

	// One entry per account in CII; the means of payment itself is repeated in each.
	const means = children(settlement, 'SpecifiedTradeSettlementPaymentMeans')
	const creditTransfers: CreditTransfer[] = means
		.map((entry) => {
			const account = child(entry, 'PayeePartyCreditorFinancialAccount')
			return {
				account: textAt(account, 'IBANID') ?? textAt(account, 'ProprietaryID'),
				accountName: textAt(account, 'AccountName'),
				bic: textAt(entry, 'PayeeSpecifiedCreditorFinancialInstitution', 'BICID'),
			}
		})
		.filter((transfer) => transfer.account !== null || transfer.accountName !== null || transfer.bic !== null)
	const firstOf = (...path: string[]): string | null => {
		for (const entry of means) {
			const value = textAt(entry, ...path)
			if (value !== null) return value
		}
		return null
	}
	const terms = children(settlement, 'SpecifiedTradePaymentTerms')
	const termsText = terms.map((entry) => textAt(entry, 'Description')).filter(present)

	const firstTax = child(settlement, 'ApplicableTradeTax')

	const lines: InvoiceLine[] = children(transaction, LINE).map((item) => {
		const lineSettlement = child(item, LINE_SETTLEMENT)
		const object = children(lineSettlement, 'AdditionalReferencedDocument').find(
			(reference) => textAt(reference, 'TypeCode') === TYPE_INVOICED_OBJECT,
		)
		const objectId = textAt(object, DOCUMENT_ID)
		return {
			...lineItem(item, money, 'BilledQuantity'),
			objectId: objectId === null ? null : { value: objectId, scheme: textAt(object, 'ReferenceTypeCode') },
			orderLineReference: textAt(item, LINE_AGREEMENT, 'BuyerOrderReferencedDocument', 'LineID'),
			period: startEnd(child(lineSettlement, 'BillingSpecifiedPeriod')),
		}
	})

	const shipTo = child(delivery, 'ShipToTradeParty')
	const shipToId: Identifier | null = identifier(child(shipTo, 'GlobalID')) ?? identifier(child(shipTo, 'ID'))
	const deliveryDate = date(descend(delivery, 'ActualDeliverySupplyChainEvent', 'OccurrenceDateTime'))
	const deliveryAddress = postalAddress(child(shipTo, 'PostalTradeAddress'))
	const deliveryName = textAt(shipTo, 'Name')

	return {
		number: textAt(header, 'ID'),
		issueDate: date(child(header, 'IssueDateTime')),
		typeCode: textAt(header, 'TypeCode'),
		currency,
		taxCurrency,
		taxPointDate: date(child(firstTax, 'TaxPointDate')),
		taxPointDateCode: textAt(firstTax, 'DueDateTypeCode'),
		buyerReference: textAt(agreement, 'BuyerReference'),
		projectReference: textAt(agreement, 'SpecifiedProcuringProject', 'ID'),
		contractReference: textAt(agreement, 'ContractReferencedDocument', DOCUMENT_ID),
		purchaseOrderReference: textAt(agreement, 'BuyerOrderReferencedDocument', DOCUMENT_ID),
		salesOrderReference: textAt(agreement, 'SellerOrderReferencedDocument', DOCUMENT_ID),
		receivingAdviceReference: textAt(delivery, 'ReceivingAdviceReferencedDocument', DOCUMENT_ID),
		despatchAdviceReference: textAt(delivery, 'DespatchAdviceReferencedDocument', DOCUMENT_ID),
		tenderReference: textAt(referenceOfType(TYPE_TENDER), DOCUMENT_ID),
		objectReference:
			objectReference === null
				? null
				: { value: objectReference, scheme: textAt(invoicedObject, 'ReferenceTypeCode') },
		buyerAccountingReference: textAt(settlement, 'ReceivableSpecifiedTradeAccountingAccount', 'ID'),
		notes: notes(header),
		precedingInvoices: children(settlement, 'InvoiceReferencedDocument')
			.map((reference) => ({
				number: textAt(reference, DOCUMENT_ID) ?? '',
				date: date(child(reference, 'FormattedIssueDateTime')),
			}))
			.filter((reference) => reference.number !== ''),
		seller: party(child(agreement, 'SellerTradeParty')),
		buyer: party(child(agreement, 'BuyerTradeParty')),
		payee: party(child(settlement, 'PayeeTradeParty')),
		taxRepresentative: party(child(agreement, 'SellerTaxRepresentativeTradeParty')),
		delivery:
			deliveryName === null && shipToId === null && deliveryDate === null && deliveryAddress === null
				? null
				: { name: deliveryName, locationId: shipToId, date: deliveryDate, address: deliveryAddress },
		period: startEnd(child(settlement, 'BillingSpecifiedPeriod')),
		payment: {
			meansCode: firstOf('TypeCode'),
			meansText: firstOf('Information'),
			remittance: textAt(settlement, 'PaymentReference'),
			creditTransfers,
			cardNumber: firstOf('ApplicableTradeSettlementFinancialCard', 'ID'),
			cardHolder: firstOf('ApplicableTradeSettlementFinancialCard', 'CardholderName'),
			mandate: terms.map((entry) => textAt(entry, 'DirectDebitMandateID')).find(present) ?? null,
			creditorId: textAt(settlement, 'CreditorReferenceID'),
			debitedAccount: firstOf('PayerPartyDebtorFinancialAccount', 'IBANID'),
			terms: termsText.length > 0 ? termsText.join('\n') : null,
			dueDate: terms.map((entry) => date(child(entry, 'DueDateDateTime'))).find(present) ?? null,
		},
		allowancesCharges: children(settlement, 'SpecifiedTradeAllowanceCharge').map((entry) =>
			allowanceCharge(entry, money),
		),
		totals: totals(child(settlement, SUMMATION), money, currency, taxCurrency),
		vatBreakdown: vatBreakdown(settlement, money),
		attachments: references
			.filter((reference) => {
				const type = textAt(reference, 'TypeCode')
				return type !== TYPE_TENDER && type !== TYPE_INVOICED_OBJECT
			})
			.map(attachment),
		lines,
	}
}
