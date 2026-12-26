// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Decides what the invoice view says: which fields of an invoice are shown in which group, under
// which name, and which business term of EN 16931 (BT or BG number) each of them is. The Vue
// components only lay these lists out. Fields without a value are left out.

import type { AllowanceCharge, Amount, Invoice, InvoiceLine, Party } from '../core/invoice/model.ts'
import type { Format } from './formatting.ts'
import type { InvoiceTexts, LabelKey } from './invoice-texts.ts'

export interface Field {
	label: string
	/** The number of the business term or group in EN 16931, such as "BT-1". */
	term: string
	value: string
}

export interface TotalRow extends Field {
	/** The amount the invoice comes down to. */
	final: boolean
}

export type PartyRole = 'seller' | 'buyer' | 'payee' | 'taxRepresentative'

type PartyField =
	| 'name'
	| 'tradingName'
	| 'identifier'
	| 'legalRegistration'
	| 'vatId'
	| 'taxRegistration'
	| 'legalInfo'
	| 'electronicAddress'
	| 'address'
	| 'contact'
	| 'phone'
	| 'email'

// The same kind of information has its own term number for each party. An empty entry is a field
// that EN 16931 does not have for that party; if a file carries it anyway, it is shown unnumbered.
const PARTY_TERMS: Record<PartyRole, Record<PartyField, string>> = {
	seller: {
		name: 'BT-27',
		tradingName: 'BT-28',
		identifier: 'BT-29',
		legalRegistration: 'BT-30',
		vatId: 'BT-31',
		taxRegistration: 'BT-32',
		legalInfo: 'BT-33',
		electronicAddress: 'BT-34',
		address: 'BG-5',
		contact: 'BT-41',
		phone: 'BT-42',
		email: 'BT-43',
	},
	buyer: {
		name: 'BT-44',
		tradingName: 'BT-45',
		identifier: 'BT-46',
		legalRegistration: 'BT-47',
		vatId: 'BT-48',
		taxRegistration: '',
		legalInfo: '',
		electronicAddress: 'BT-49',
		address: 'BG-8',
		contact: 'BT-56',
		phone: 'BT-57',
		email: 'BT-58',
	},
	payee: {
		name: 'BT-59',
		tradingName: '',
		identifier: 'BT-60',
		legalRegistration: 'BT-61',
		vatId: '',
		taxRegistration: '',
		legalInfo: '',
		electronicAddress: '',
		address: '',
		contact: '',
		phone: '',
		email: '',
	},
	taxRepresentative: {
		name: 'BT-62',
		tradingName: '',
		identifier: '',
		legalRegistration: '',
		vatId: 'BT-63',
		taxRegistration: '',
		legalInfo: '',
		electronicAddress: '',
		address: 'BG-12',
		contact: '',
		phone: '',
		email: '',
	},
}

export interface InvoicePresenter {
	/** "Rechnung", "Gutschrift" and so on, from the type code. Null for a code without a name here. */
	typeLabel(invoice: Invoice): string | null
	/** The three things a reader looks for first: date, due date, amount due. */
	keyFacts(invoice: Invoice): Field[]
	detailFields(invoice: Invoice): Field[]
	partyTerm(role: PartyRole, field: 'name' | 'address'): string
	partyFields(party: Party, role: PartyRole): Field[]
	paymentFields(invoice: Invoice): Field[]
	deliveryFields(invoice: Invoice): Field[]
	totalRows(invoice: Invoice): TotalRow[]
	lineDetailFields(line: InvoiceLine): Field[]
	/** "19 %", or "0 %, Steuerbefreit" for a category other than the standard rate. */
	vatText(category: string | null, rate: string | null): string
	vatCategory(category: string | null): string
	/** "je 100 Stück" when a price is not for one unit, and list price and discount if given. */
	priceNotes(line: InvoiceLine): string[]
	/** One line of text for an allowance or charge on an invoice line. */
	allowanceChargeText(entry: AllowanceCharge): string
	allowanceChargeTerm(entry: AllowanceCharge, level: 'document' | 'line'): string
}

export function createPresenter(texts: InvoiceTexts, format: Format): InvoicePresenter {
	const label = (key: LabelKey): string => texts.labels[key]

	const add = (fields: Field[], key: LabelKey, term: string, value: string | null | undefined): void => {
		if (value !== null && value !== undefined && value !== '') {
			fields.push({ label: label(key), term, value })
		}
	}
	const money = (amount: Amount | null): string | null => (amount === null ? null : format.amount(amount))
	const date = (value: string | null): string | null => (value === null ? null : format.date(value))

	const vatCategory = (category: string | null): string =>
		category === null ? '' : (texts.vatCategories[category] ?? category)

	const vatText = (category: string | null, rate: string | null): string =>
		[
			rate === null ? null : format.percent(rate),
			// the standard rate needs no name beside its percentage
			category === null || category === 'S' ? null : vatCategory(category),
		]
			.filter(Boolean)
			.join(', ')

	return {
		typeLabel: (invoice) => (invoice.typeCode === null ? null : (texts.typeCodes[invoice.typeCode] ?? null)),

		keyFacts(invoice) {
			const fields: Field[] = []
			add(fields, 'issueDate', 'BT-2', date(invoice.issueDate))
			add(fields, 'dueDate', 'BT-9', date(invoice.payment.dueDate))
			add(fields, 'amountDue', 'BT-115', money(invoice.totals.due))
			return fields
		},

		detailFields(invoice) {
			const fields: Field[] = []
			add(fields, 'deliveryDate', 'BT-72', date(invoice.delivery?.date ?? null))
			add(fields, 'period', 'BG-14', invoice.period ? format.period(invoice.period) : null)
			add(fields, 'buyerReference', 'BT-10', invoice.buyerReference)
			add(fields, 'purchaseOrderReference', 'BT-13', invoice.purchaseOrderReference)
			add(fields, 'salesOrderReference', 'BT-14', invoice.salesOrderReference)
			add(fields, 'contractReference', 'BT-12', invoice.contractReference)
			add(fields, 'projectReference', 'BT-11', invoice.projectReference)
			add(fields, 'despatchAdviceReference', 'BT-16', invoice.despatchAdviceReference)
			add(fields, 'receivingAdviceReference', 'BT-15', invoice.receivingAdviceReference)
			add(fields, 'tenderReference', 'BT-17', invoice.tenderReference)
			add(
				fields,
				'objectReference',
				'BT-18',
				invoice.objectReference ? format.identifier(invoice.objectReference) : null,
			)
			add(fields, 'buyerAccountingReference', 'BT-19', invoice.buyerAccountingReference)
			add(fields, 'currency', 'BT-5', invoice.currency)
			add(fields, 'taxCurrency', 'BT-6', invoice.taxCurrency)
			add(fields, 'taxPointDate', 'BT-7', date(invoice.taxPointDate))
			add(fields, 'taxPointDateCode', 'BT-8', invoice.taxPointDateCode)
			return fields
		},

		partyTerm: (role, field) => PARTY_TERMS[role][field],

		partyFields(party, role) {
			const terms = PARTY_TERMS[role]
			const fields: Field[] = []
			// the trading name only where it adds something to the name above it
			add(fields, 'partyTradingName', terms.tradingName, party.tradingName === party.name ? null : party.tradingName)
			add(fields, 'partyVatId', terms.vatId, party.vatId)
			add(fields, 'partyTaxRegistration', terms.taxRegistration, party.taxRegistration)
			add(
				fields,
				'partyLegalRegistration',
				terms.legalRegistration,
				party.legalRegistration ? format.identifier(party.legalRegistration) : null,
			)
			for (const identifier of party.identifiers) {
				add(fields, 'partyIdentifier', terms.identifier, format.identifier(identifier))
			}
			add(
				fields,
				'partyElectronicAddress',
				terms.electronicAddress,
				party.electronicAddress ? format.identifier(party.electronicAddress) : null,
			)
			add(fields, 'partyContact', terms.contact, party.contact?.name)
			add(fields, 'partyPhone', terms.phone, party.contact?.phone)
			add(fields, 'partyEmail', terms.email, party.contact?.email)
			add(fields, 'partyLegalInfo', terms.legalInfo, party.legalInfo)
			return fields
		},

		paymentFields(invoice) {
			const payment = invoice.payment
			const fields: Field[] = []
			const meansName = payment.meansCode === null ? null : (texts.paymentMeans[payment.meansCode] ?? payment.meansCode)
			add(
				fields,
				'paymentMeans',
				'BT-81',
				[meansName, payment.meansText === meansName ? null : payment.meansText].filter(Boolean).join(', '),
			)
			add(fields, 'paymentTerms', 'BT-20', payment.terms)
			add(fields, 'remittance', 'BT-83', payment.remittance)
			for (const transfer of payment.creditTransfers) {
				add(fields, 'account', 'BT-84', transfer.account)
				add(fields, 'bic', 'BT-86', transfer.bic)
				add(fields, 'accountName', 'BT-85', transfer.accountName)
			}
			add(fields, 'cardNumber', 'BT-87', payment.cardNumber)
			add(fields, 'cardHolder', 'BT-88', payment.cardHolder)
			add(fields, 'mandate', 'BT-89', payment.mandate)
			add(fields, 'creditorId', 'BT-90', payment.creditorId)
			add(fields, 'debitedAccount', 'BT-91', payment.debitedAccount)
			return fields
		},

		deliveryFields(invoice) {
			const delivery = invoice.delivery
			const fields: Field[] = []
			if (!delivery) return fields
			add(fields, 'deliveryName', 'BT-70', delivery.name)
			add(fields, 'deliveryLocation', 'BT-71', delivery.locationId ? format.identifier(delivery.locationId) : null)
			add(
				fields,
				'deliveryAddress',
				'BG-15',
				delivery.address ? format.addressLines(delivery.address).join(', ') : null,
			)
			return fields
		},

		totalRows(invoice) {
			const totals = invoice.totals
			const fields: Field[] = []
			add(fields, 'totalLineNet', 'BT-106', money(totals.lineNet))
			add(fields, 'totalAllowances', 'BT-107', money(totals.allowances))
			add(fields, 'totalCharges', 'BT-108', money(totals.charges))
			add(fields, 'totalNet', 'BT-109', money(totals.net))
			add(fields, 'totalVat', 'BT-110', money(totals.vat))
			add(fields, 'totalVatTaxCurrency', 'BT-111', money(totals.vatInTaxCurrency))
			add(fields, 'totalGross', 'BT-112', money(totals.gross))
			add(fields, 'totalPaid', 'BT-113', money(totals.paid))
			add(fields, 'totalRounding', 'BT-114', money(totals.rounding))
			add(fields, 'totalDue', 'BT-115', money(totals.due))
			return fields.map((field) => ({ ...field, final: field.term === 'BT-115' }))
		},

		lineDetailFields(line) {
			const fields: Field[] = []
			add(fields, 'itemSellerId', 'BT-155', line.sellerItemId)
			add(fields, 'itemBuyerId', 'BT-156', line.buyerItemId)
			add(fields, 'itemStandardId', 'BT-157', line.standardItemId ? format.identifier(line.standardItemId) : null)
			for (const classification of line.classifications) {
				add(fields, 'itemClassification', 'BT-158', format.identifier(classification))
			}
			add(fields, 'itemOrigin', 'BT-159', line.originCountry ? format.country(line.originCountry) : null)
			for (const attribute of line.attributes) {
				fields.push({ label: attribute.name || label('itemAttribute'), term: 'BG-32', value: attribute.value })
			}
			add(fields, 'linePeriod', 'BG-26', line.period ? format.period(line.period) : null)
			add(fields, 'lineOrderReference', 'BT-132', line.orderLineReference)
			add(fields, 'lineAccountingReference', 'BT-133', line.accountingReference)
			add(fields, 'lineObject', 'BT-128', line.objectId ? format.identifier(line.objectId) : null)
			add(fields, 'lineNote', 'BT-127', line.note)
			return fields
		},

		vatText,
		vatCategory,

		priceNotes(line) {
			const notes: string[] = []
			const base = line.priceBaseQuantity
			if (base && Number(base.value) !== 1) {
				notes.push(`${label('priceBase')} ${format.quantity(base)}`)
			}
			if (line.grossPrice) notes.push(`${label('grossPrice')} ${format.amount(line.grossPrice)}`)
			if (line.priceDiscount) notes.push(`${label('priceDiscount')} ${format.amount(line.priceDiscount)}`)
			return notes
		},

		allowanceChargeText(entry) {
			const what = [
				label(entry.charge ? 'charge' : 'allowance'),
				entry.reason ?? entry.reasonCode,
				entry.percentage === null ? null : format.percent(entry.percentage),
			]
				.filter(Boolean)
				.join(', ')
			return entry.amount ? `${what}: ${format.amount(entry.amount)}` : what
		},

		allowanceChargeTerm: (entry, level) =>
			level === 'document' ? (entry.charge ? 'BG-21' : 'BG-20') : entry.charge ? 'BG-28' : 'BG-27',
	}
}
