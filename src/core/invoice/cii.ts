// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads an invoice in the UN/CEFACT Cross Industry Invoice syntax: ZUGFeRD 2, Factur-X and
// XRechnung in CII. ZUGFeRD 1 is an older version of the same syntax that names some of its
// groups differently; those names are given as alternatives.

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
	Party,
	VatBreakdown,
} from './model.ts'

const HEADER = ['ExchangedDocument', 'HeaderExchangedDocument']
const TRANSACTION = ['SupplyChainTradeTransaction', 'SpecifiedSupplyChainTradeTransaction']
const AGREEMENT = ['ApplicableHeaderTradeAgreement', 'ApplicableSupplyChainTradeAgreement']
const DELIVERY = ['ApplicableHeaderTradeDelivery', 'ApplicableSupplyChainTradeDelivery']
const SETTLEMENT = ['ApplicableHeaderTradeSettlement', 'ApplicableSupplyChainTradeSettlement']
const SUMMATION = ['SpecifiedTradeSettlementHeaderMonetarySummation', 'SpecifiedTradeSettlementMonetarySummation']
const LINE_AGREEMENT = ['SpecifiedLineTradeAgreement', 'SpecifiedSupplyChainTradeAgreement']
const LINE_DELIVERY = ['SpecifiedLineTradeDelivery', 'SpecifiedSupplyChainTradeDelivery']
const LINE_SETTLEMENT = ['SpecifiedLineTradeSettlement', 'SpecifiedSupplyChainTradeSettlement']
const LINE_SUMMATION = ['SpecifiedTradeSettlementLineMonetarySummation', 'SpecifiedTradeSettlementMonetarySummation']
const TAX_RATE = ['RateApplicablePercent', 'ApplicablePercent']
const DOCUMENT_ID = ['IssuerAssignedID', 'ID']

// Type codes of a referenced document (UNTDID 1001) that decide what the reference means.
const TYPE_TENDER = '50'
const TYPE_INVOICED_OBJECT = '130'

// A date sits one level down, in a DateTimeString or DateString element.
function date(element: Element | null): string | null {
	return isoDate(text(element?.firstElementChild) ?? text(element))
}

function postalAddress(element: Element | null): Address | null {
	return address(
		[textAt(element, 'LineOne'), textAt(element, 'LineTwo'), textAt(element, 'LineThree')],
		textAt(element, 'CityName'),
		textAt(element, 'PostcodeCode'),
		textAt(element, 'CountrySubDivisionName'),
		textAt(element, 'CountryID'),
	)
}

function party(element: Element | null): Party | null {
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

export function parseCiiInvoice(document: Document): Invoice {
	const root = document.documentElement
	const header = child(root, HEADER)
	const transaction = child(root, TRANSACTION)
	const agreement = child(transaction, AGREEMENT)
	const delivery = child(transaction, DELIVERY)
	const settlement = child(transaction, SETTLEMENT)
	const summation = child(settlement, SUMMATION)

	const currency = textAt(settlement, 'InvoiceCurrencyCode')
	const taxCurrency = textAt(settlement, 'TaxCurrencyCode')
	// Amounts in CII carry no currency of their own, with the tax total as the one exception.
	const money = (element: Element | null): Amount | null => amount(element, currency)

	const allowanceCharge = (element: Element): AllowanceCharge => {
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

	// References to other documents, told apart by their type code.
	const references = children(agreement, 'AdditionalReferencedDocument')
	const referenceOfType = (type: string): Element | null =>
		references.find((reference) => textAt(reference, 'TypeCode') === type) ?? null
	const invoicedObject = referenceOfType(TYPE_INVOICED_OBJECT)
	const attachments: Attachment[] = references
		.filter((reference) => {
			const type = textAt(reference, 'TypeCode')
			return type !== TYPE_TENDER && type !== TYPE_INVOICED_OBJECT
		})
		.map((reference) => {
			const file = child(reference, 'AttachmentBinaryObject')
			return {
				reference: textAt(reference, DOCUMENT_ID),
				description: textAt(reference, 'Name'),
				uri: textAt(reference, 'URIID'),
				fileName: attribute(file, 'filename'),
				mimeType: attribute(file, 'mimeCode'),
				content: text(file),
			}
		})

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

	const taxTotals = children(summation, 'TaxTotalAmount')
	const taxTotalIn = (code: string | null): Element | null =>
		taxTotals.find((total) => attribute(total, 'currencyID') === code) ?? null
	const separateTaxCurrency = taxCurrency !== null && taxCurrency !== currency

	const vatBreakdown: VatBreakdown[] = children(settlement, 'ApplicableTradeTax').map((tax) => ({
		taxableAmount: money(child(tax, 'BasisAmount')),
		taxAmount: money(child(tax, 'CalculatedAmount')),
		category: textAt(tax, 'CategoryCode'),
		rate: textAt(tax, TAX_RATE),
		exemptionReason: textAt(tax, 'ExemptionReason'),
		exemptionReasonCode: textAt(tax, 'ExemptionReasonCode'),
	}))
	const firstTax = child(settlement, 'ApplicableTradeTax')

	const lines: InvoiceLine[] = children(transaction, 'IncludedSupplyChainTradeLineItem').map((item) => {
		const lineDocument = child(item, 'AssociatedDocumentLineDocument')
		const product = child(item, 'SpecifiedTradeProduct')
		const lineAgreement = child(item, LINE_AGREEMENT)
		const lineSettlement = child(item, LINE_SETTLEMENT)
		const grossPrice = child(lineAgreement, 'GrossPriceProductTradePrice')
		const netPrice = child(lineAgreement, 'NetPriceProductTradePrice')
		const tax = child(lineSettlement, 'ApplicableTradeTax')
		const linePeriod = child(lineSettlement, 'BillingSpecifiedPeriod')
		const object = children(lineSettlement, 'AdditionalReferencedDocument').find(
			(reference) => textAt(reference, 'TypeCode') === TYPE_INVOICED_OBJECT,
		)
		const objectId = textAt(object, DOCUMENT_ID)
		return {
			id: textAt(lineDocument, 'LineID'),
			note: textAt(lineDocument, 'IncludedNote', 'Content'),
			objectId: objectId === null ? null : { value: objectId, scheme: textAt(object, 'ReferenceTypeCode') },
			quantity: quantity(descend(item, LINE_DELIVERY, 'BilledQuantity')),
			netAmount: money(descend(lineSettlement, LINE_SUMMATION, 'LineTotalAmount')),
			orderLineReference: textAt(lineAgreement, 'BuyerOrderReferencedDocument', 'LineID'),
			accountingReference: textAt(lineSettlement, 'ReceivableSpecifiedTradeAccountingAccount', 'ID'),
			period: period(date(child(linePeriod, 'StartDateTime')), date(child(linePeriod, 'EndDateTime'))),
			allowancesCharges: children(lineSettlement, 'SpecifiedTradeAllowanceCharge').map(allowanceCharge),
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
	})

	const shipTo = child(delivery, 'ShipToTradeParty')
	const shipToId: Identifier | null = identifier(child(shipTo, 'GlobalID')) ?? identifier(child(shipTo, 'ID'))
	const deliveryDate = date(descend(delivery, 'ActualDeliverySupplyChainEvent', 'OccurrenceDateTime'))
	const deliveryAddress = postalAddress(child(shipTo, 'PostalTradeAddress'))
	const deliveryName = textAt(shipTo, 'Name')
	const billingPeriod = child(settlement, 'BillingSpecifiedPeriod')
	const objectReference = textAt(invoicedObject, DOCUMENT_ID)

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
		notes: children(header, 'IncludedNote')
			.map((note) => ({ subject: textAt(note, 'SubjectCode'), text: textAt(note, 'Content') ?? '' }))
			.filter((note) => note.text !== ''),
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
		period: period(date(child(billingPeriod, 'StartDateTime')), date(child(billingPeriod, 'EndDateTime'))),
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
		allowancesCharges: children(settlement, 'SpecifiedTradeAllowanceCharge').map(allowanceCharge),
		totals: {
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
		},
		vatBreakdown,
		attachments,
		lines,
	}
}
