// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Decides what the invoice view says: which fields of an invoice are shown in which group, under
// which name, and which business term of EN 16931 (BT or BG number) each of them is. The Vue
// components only lay these lists out. Fields without a value are left out.

import { readCashDiscount } from '../core/invoice/skonto.ts'
import type { Invoice, Party } from '../core/invoice/model.ts'
import type { Format } from './formatting.ts'
import type { InvoiceTexts } from './invoice-texts.ts'
import { createSharedFields, type AllowanceRow, type Field, type LineRow, type TotalRow, type VatRow } from './shared-fields.ts'

export type { AllowanceRow, Field, LineRow, TotalRow, VatRow }

/** "unnumbered" is a party of a document that EN 16931 does not describe, such as an order. */
export type PartyRole = 'seller' | 'buyer' | 'payee' | 'taxRepresentative' | 'unnumbered'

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

const NO_TERMS: Record<PartyField, string> = {
	name: '',
	tradingName: '',
	identifier: '',
	legalRegistration: '',
	vatId: '',
	taxRegistration: '',
	legalInfo: '',
	electronicAddress: '',
	address: '',
	contact: '',
	phone: '',
	email: '',
}

// The same kind of information has its own term number for each party. A field that EN 16931
// does not have for a party is shown unnumbered if a file carries it anyway.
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
		...NO_TERMS,
		name: 'BT-44',
		tradingName: 'BT-45',
		identifier: 'BT-46',
		legalRegistration: 'BT-47',
		vatId: 'BT-48',
		electronicAddress: 'BT-49',
		address: 'BG-8',
		contact: 'BT-56',
		phone: 'BT-57',
		email: 'BT-58',
	},
	payee: { ...NO_TERMS, name: 'BT-59', identifier: 'BT-60', legalRegistration: 'BT-61' },
	taxRepresentative: { ...NO_TERMS, name: 'BT-62', vatId: 'BT-63', address: 'BG-12' },
	unnumbered: NO_TERMS,
}

/** What is shown of a party below its name and address. The same for every kind of document. */
export interface PartyPresenter {
	/** The name of the party. Some documents name a party only by an identifier; then that. */
	partyHeading(party: Party): string
	partyTerm(role: PartyRole, field: 'name' | 'address'): string
	partyFields(party: Party, role: PartyRole): Field[]
}

export interface InvoicePresenter extends PartyPresenter {
	/** "Rechnung", "Gutschrift" and so on, from the type code. Null for a code without a name here. */
	typeLabel(invoice: Invoice): string | null
	/** The three things a reader looks for first: date, due date, amount due. */
	keyFacts(invoice: Invoice): Field[]
	detailFields(invoice: Invoice): Field[]
	paymentFields(invoice: Invoice): Field[]
	deliveryFields(invoice: Invoice): Field[]
	lineRows(invoice: Invoice): LineRow[]
	allowanceRows(invoice: Invoice): AllowanceRow[]
	vatRows(invoice: Invoice): VatRow[]
	totalRows(invoice: Invoice): TotalRow[]
}

export function createPartyPresenter(texts: InvoiceTexts, format: Format): PartyPresenter {
	const { add } = createSharedFields(texts, format)
	return {
		partyHeading(party) {
			const identifier = party.identifiers[0] ?? party.electronicAddress
			return party.name ?? party.tradingName ?? (identifier ? format.identifier(identifier) : '')
		},

		partyTerm: (role, field) => PARTY_TERMS[role][field],

		partyFields(party, role) {
			const terms = PARTY_TERMS[role]
			const fields: Field[] = []
			// the trading name only where it adds something to the name above it
			add(fields, 'partyTradingName', terms.tradingName, party.tradingName === party.name ? null : party.tradingName)
			add(fields, 'partyVatId', terms.vatId, party.vatId)
			add(fields, 'partyTaxRegistration', terms.taxRegistration, party.taxRegistration)
			// some systems write the VAT number again as the registration number
			add(
				fields,
				'partyLegalRegistration',
				terms.legalRegistration,
				party.legalRegistration && party.legalRegistration.value !== party.vatId
					? format.identifier(party.legalRegistration)
					: null,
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
	}
}

export function createPresenter(texts: InvoiceTexts, format: Format): InvoicePresenter {
	const shared = createSharedFields(texts, format)
	const { add, money, date } = shared

	return {
		...createPartyPresenter(texts, format),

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
			// cash discount is written into the payment terms in a coded form: shown in words, with what it comes to
			const { offers, text } = readCashDiscount(payment.terms, invoice.totals.due)
			const money = (value: string | null): string | null => (value === null ? null : format.amount({ value, currency: invoice.currency }))
			add(fields, 'paymentTerms', 'BT-20', text)
			for (const offer of offers) {
				const words = texts.cashDiscount({
					percent: format.percent(offer.percent),
					days: offer.days,
					base: money(offer.base),
					discount: money(offer.discount),
					payable: money(offer.payable),
				})
				add(fields, 'cashDiscount', 'BT-20', words)
			}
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

		lineRows(invoice) {
			return invoice.lines.map((line) => {
				const details = shared.itemFields(line, true)
				add(details, 'linePeriod', 'BG-26', line.period ? format.period(line.period) : null)
				add(details, 'lineOrderReference', 'BT-132', line.orderLineReference)
				add(details, 'lineAccountingReference', 'BT-133', line.accountingReference)
				add(details, 'lineObject', 'BT-128', line.objectId ? format.identifier(line.objectId) : null)
				add(details, 'lineNote', 'BT-127', line.note)
				return shared.lineRow(line, details, true)
			})
		},

		allowanceRows: (invoice) => shared.allowanceRows(invoice.allowancesCharges, true),
		vatRows: (invoice) => shared.vatRows(invoice.vatBreakdown),
		totalRows: (invoice) => shared.totalRows(invoice.totals, true, 'totalDue'),
	}
}
