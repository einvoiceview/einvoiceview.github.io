// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// What the views of an invoice and of an order have in common: how a named value, a line, an
// allowance, a VAT entry and a total are turned into text. The term numbers (BT and BG) belong
// to EN 16931, which describes invoices; an order is shown without them.

import type { AllowanceCharge, Amount, ItemInfo, LineItem, Totals, VatBreakdown } from '../core/invoice/model.ts'
import type { Format } from './formatting.ts'
import type { InvoiceTexts, LabelKey } from './invoice-texts.ts'

export interface Field {
	label: string
	/** The number of the business term or group in EN 16931, such as "BT-1". Empty for none. */
	term: string
	value: string
}

export interface TotalRow extends Field {
	/** The amount the document comes down to. */
	final: boolean
}

export interface Adjustment {
	text: string
	term: string
}

/** One line of the table of lines, ready to show. */
export interface LineRow {
	id: string
	name: string
	description: string
	details: Field[]
	adjustments: Adjustment[]
	quantity: string
	price: string
	priceNotes: string[]
	vat: string
	amount: string
}

export interface AllowanceRow {
	kind: string
	term: string
	reason: string
	base: string
	percent: string
	vat: string
	amount: string
}

export interface VatRow {
	category: string
	rate: string
	taxable: string
	tax: string
	exemption: string
}

export interface SharedFields {
	label(key: LabelKey): string
	/** Appends a field, unless it has no value. */
	add(fields: Field[], key: LabelKey, term: string, value: string | null | undefined): void
	money(amount: Amount | null): string | null
	date(value: string | null): string | null
	/** "19 %", or "0 %, Steuerbefreit" for a category other than the standard rate. */
	vatText(category: string | null, rate: string | null): string
	/** What is known about the item of a line: its numbers, classification, origin, properties. */
	itemFields(line: ItemInfo, numbered: boolean): Field[]
	/** The description of an item, unless it only repeats the name. */
	description(line: ItemInfo): string
	lineRow(line: LineItem, details: Field[], numbered: boolean): LineRow
	allowanceRows(entries: AllowanceCharge[], numbered: boolean): AllowanceRow[]
	vatRows(breakdown: VatBreakdown[]): VatRow[]
	totalRows(totals: Totals, numbered: boolean, payableLabel: LabelKey): TotalRow[]
}

export function createSharedFields(texts: InvoiceTexts, format: Format): SharedFields {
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

	// the reason in words, else what its code stands for, else the code
	const reason = (entry: AllowanceCharge): string =>
		entry.reason ?? (entry.reasonCode === null ? '' : (texts.adjustmentReasons[entry.reasonCode] ?? entry.reasonCode))

	const adjustmentText = (entry: AllowanceCharge): string => {
		const what = [
			label(entry.charge ? 'charge' : 'allowance'),
			reason(entry),
			entry.percentage === null ? null : format.percent(entry.percentage),
		]
			.filter(Boolean)
			.join(', ')
		return entry.amount ? `${what}: ${format.amount(entry.amount)}` : what
	}

	// A description that only repeats the name tells the reader nothing. Many systems write the
	// name there again, some with the item number in brackets in front: "[A-100] Name".
	const description = (line: ItemInfo): string => {
		const text = line.description ?? ''
		const name = line.name ?? ''
		const withoutNumber = text.replace(/^\[[^\]]*\]\s*/, '')
		return text === name || withoutNumber === name ? '' : text
	}

	// "0,00" for something that did not happen (nothing paid, nothing rounded) is left out.
	const unlessZero = (amount: Amount | null): string | null =>
		amount !== null && Number(amount.value) === 0 ? null : money(amount)

	const priceNotes = (line: LineItem): string[] => {
		const notes: string[] = []
		const base = line.priceBaseQuantity
		if (base && Number(base.value) !== 1) {
			notes.push(`${label('priceBase')} ${format.quantity(base)}`)
		}
		if (line.grossPrice) notes.push(`${label('grossPrice')} ${format.amount(line.grossPrice)}`)
		if (line.priceDiscount) notes.push(`${label('priceDiscount')} ${format.amount(line.priceDiscount)}`)
		return notes
	}

	return {
		label,
		add,
		money,
		date,
		vatText,
		description,

		itemFields(line, numbered) {
			const term = (number: string): string => (numbered ? number : '')
			const fields: Field[] = []
			add(fields, 'itemSellerId', term('BT-155'), line.sellerItemId)
			add(fields, 'itemBuyerId', term('BT-156'), line.buyerItemId)
			add(
				fields,
				'itemStandardId',
				term('BT-157'),
				line.standardItemId ? format.identifier(line.standardItemId) : null,
			)
			for (const classification of line.classifications) {
				add(fields, 'itemClassification', term('BT-158'), format.identifier(classification))
			}
			add(fields, 'itemOrigin', term('BT-159'), line.originCountry ? format.country(line.originCountry) : null)
			for (const attribute of line.attributes) {
				fields.push({
					label: attribute.name || label('itemAttribute'),
					term: term('BG-32'),
					value: attribute.value,
				})
			}
			return fields
		},

		lineRow(line, details, numbered) {
			return {
				id: line.id ?? '',
				name: line.name ?? '',
				description: description(line),
				details,
				adjustments: line.allowancesCharges.map((entry) => ({
					text: adjustmentText(entry),
					term: numbered ? (entry.charge ? 'BG-28' : 'BG-27') : '',
				})),
				quantity: line.quantity ? format.quantity(line.quantity) : '',
				price: money(line.netPrice) ?? '',
				priceNotes: priceNotes(line),
				vat: vatText(line.vatCategory, line.vatRate),
				amount: money(line.netAmount) ?? '',
			}
		},

		allowanceRows(entries, numbered) {
			return entries.map((entry) => ({
				kind: label(entry.charge ? 'charge' : 'allowance'),
				term: numbered ? (entry.charge ? 'BG-21' : 'BG-20') : '',
				reason: reason(entry),
				base: money(entry.baseAmount) ?? '',
				percent: entry.percentage === null ? '' : format.percent(entry.percentage),
				vat: vatText(entry.vatCategory, entry.vatRate),
				amount: money(entry.amount) ?? '',
			}))
		},

		vatRows(breakdown) {
			return breakdown.map((entry) => ({
				category: vatCategory(entry.category),
				rate: entry.rate === null ? '' : format.percent(entry.rate),
				taxable: money(entry.taxableAmount) ?? '',
				tax: money(entry.taxAmount) ?? '',
				exemption: entry.exemptionReason ?? entry.exemptionReasonCode ?? '',
			}))
		},

		totalRows(totals, numbered, payableLabel) {
			const term = (number: string): string => (numbered ? number : '')
			const fields: Field[] = []
			add(fields, 'totalLineNet', term('BT-106'), money(totals.lineNet))
			add(fields, 'totalAllowances', term('BT-107'), unlessZero(totals.allowances))
			add(fields, 'totalCharges', term('BT-108'), unlessZero(totals.charges))
			add(fields, 'totalNet', term('BT-109'), money(totals.net))
			add(fields, 'totalVat', term('BT-110'), money(totals.vat))
			add(fields, 'totalVatTaxCurrency', term('BT-111'), money(totals.vatInTaxCurrency))
			add(fields, 'totalGross', term('BT-112'), money(totals.gross))
			add(fields, 'totalPaid', term('BT-113'), unlessZero(totals.paid))
			add(fields, 'totalRounding', term('BT-114'), unlessZero(totals.rounding))
			add(fields, payableLabel, term('BT-115'), money(totals.due))
			// the amount to pay where the document states one, else its total with VAT
			const final = totals.due !== null ? label(payableLabel) : label('totalGross')
			return fields.map((field) => ({ ...field, final: field.label === final }))
		},
	}
}
