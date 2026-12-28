// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The viewer's own look at identifiers and dates. The examples for the check digits are the
// ones the specifications give; the wrong ones differ from them in one character.

import { describe, expect, it } from 'vitest'
import { detect } from '../src/core/detect.ts'
import { ibanChecksumFits, leitwegIdChecksumFits, looksLikeIban, looksLikeLeitwegId, vatIdForm } from '../src/core/identifiers.ts'
import { parseInvoice } from '../src/core/invoice/index.ts'
import { checkPlausibility } from '../src/core/invoice/plausibility.ts'
import { parseXml } from '../src/core/xml.ts'
import { pairedCiiInvoice, pairedUblInvoice } from './helpers/invoices.ts'

describe('the check digits of an IBAN', () => {
	it('fit for the examples of the payment guidelines and for an IBAN written with spaces or in small letters', () => {
		// the two IBANs in the examples of EPC069-12
		expect(ibanChecksumFits('DE71110220330123456789')).toBe(true)
		expect(ibanChecksumFits('FR1420041010050500013M02606')).toBe(true)
		expect(ibanChecksumFits('DE02 1203 0000 0000 2020 51')).toBe(true)
		expect(ibanChecksumFits('de02120300000000202051')).toBe(true)
	})

	it('do not fit once a digit is changed or two are swapped', () => {
		expect(ibanChecksumFits('DE02120300000000202052')).toBe(false)
		expect(ibanChecksumFits('DE02120300000000200251')).toBe(false)
		expect(ibanChecksumFits('DE12123456781234567890')).toBe(false)
	})

	it('are only asked of what has the shape of an IBAN', () => {
		expect(looksLikeIban('DE02120300000000202051')).toBe(true)
		for (const other of ['4711', 'Konto 123456', '12345678901234567890', 'DE0212', 'D102120300000000202051']) expect(looksLikeIban(other)).toBe(false)
	})
})

describe('the check digits of a Leitweg-ID', () => {
	it('fit for the example of the format specification, with or without a fine address, in small letters too', () => {
		expect(leitwegIdChecksumFits('04011000-1234512345-06')).toBe(true)
		expect(leitwegIdChecksumFits('04011000-12345-03')).toBe(true)
		// letters count as numbers from A = 10: 991 10 11 12 00 leaves 69 when divided by 97, and 98 - 69 is 29
		expect(leitwegIdChecksumFits('991-AB12-29')).toBe(true)
		expect(leitwegIdChecksumFits('991-ab12-29')).toBe(true)
		expect(leitwegIdChecksumFits('991-AB12-41')).toBe(false)
	})

	it('do not fit once a character is changed', () => {
		expect(leitwegIdChecksumFits('04011000-1234512345-07')).toBe(false)
		expect(leitwegIdChecksumFits('04011000-1234512346-06')).toBe(false)
		expect(leitwegIdChecksumFits('04011000-12345-34')).toBe(false)
	})

	it('are only asked of a reference that has the shape of a Leitweg-ID', () => {
		expect(looksLikeLeitwegId('04011000-12345-03')).toBe(true)
		expect(looksLikeLeitwegId('99-66')).toBe(true)
		// an order number, a number without check digits, a federal state that does not exist
		for (const other of ['R-2026-0815', '4711', 'PO 12345', '17011000-12345-03', '0-12', '04011000-12345-3']) expect(looksLikeLeitwegId(other)).toBe(false)
	})
})

describe('the form of a VAT identification number', () => {
	const fits = (value: string) => vatIdForm(value)?.fits ?? null

	it('is the one the tax office names for the member state', () => {
		for (const right of ['DE123456789', 'ATU12345678', 'BE0123456789', 'FR12345678901', 'FRXX123456789', 'NL123456789B01', 'IT12345678901', 'PL1234567890', 'SE123456789001', 'EL123456789', 'ESX1234567X', 'IE1234567WA', 'IE1A23456B', 'XI123456789', 'XIGD123', 'RO1234567890', 'CZ12345678', 'LT123456789012']) {
			expect(`${right} ${fits(right)}`).toBe(`${right} true`)
		}
		for (const wrong of ['DE12345678', 'DE1234567890', 'DE12345ABC', 'DE/12/345/67890', 'AT12345678', 'ATU123456789', 'SE123456789012', 'RO0123456789', 'BE123456789', 'XIGD12']) {
			expect(`${wrong} ${fits(wrong)}`).toBe(`${wrong} false`)
		}
	})

	it('is read without the spaces and dots a number is sometimes written with', () => {
		expect(fits('DE 123 456 789')).toBe(true)
		expect(fits('de123456789')).toBe(true)
		expect(fits('NL 1234.56.789.B01')).toBe(true)
	})

	it('is not judged for a country the leaflet does not cover', () => {
		for (const other of ['CHE123456789', 'GB123456789', 'NO123456789MVA', 'US12-3456789', '12/345/67890']) expect(vatIdForm(other)).toBeNull()
	})
})

function invoice(text: string) {
	const document = parseXml(new TextEncoder().encode(text)).document!
	return parseInvoice(document, detect(document))!
}

const TODAY = '2026-12-28'
const remarks = (text: string, today = TODAY) => checkPlausibility(invoice(text), today).remarks.map((found) => `${found.kind}${found.role ? ` ${found.role}` : ''}${found.line ? ` line ${found.line}` : ''}: ${found.value}${found.other ? ` / ${found.other}` : ''}`)

describe('the look at identifiers and dates of an invoice', () => {
	it('finds nothing in the invented invoice, in either syntax, and says how much it looked at', () => {
		// an IBAN, a Leitweg-ID, two VAT numbers, the invoice date, the due date and the invoicing period
		expect(checkPlausibility(invoice(pairedUblInvoice), TODAY)).toEqual({ checked: 7, remarks: [] })
		expect(checkPlausibility(invoice(pairedCiiInvoice), TODAY)).toEqual({ checked: 7, remarks: [] })
	})

	it('finds an IBAN with a wrong digit, whatever the payment code, and leaves another kind of account number alone', () => {
		expect(remarks(pairedUblInvoice.replace('DE02120300000000202051', 'DE02120300000000202052'))).toEqual(['ibanChecksum paymentAccount: DE02120300000000202052'])
		expect(remarks(pairedCiiInvoice.replace('DE02120300000000202051', 'DE02 1203 0000 0000 2020 52'))).toEqual(['ibanChecksum paymentAccount: DE02120300000000202052'])
		expect(remarks(pairedUblInvoice.replace('DE02120300000000202051', '0000202051'))).toEqual([])
	})

	it('finds a Leitweg-ID with wrong check digits, and leaves a buyer reference of another kind alone', () => {
		expect(remarks(pairedUblInvoice.replace('04011000-12345-03', '04011000-12345-34'))).toEqual(['leitwegIdChecksum: 04011000-12345-34'])
		expect(remarks(pairedUblInvoice.replace('04011000-12345-03', 'Bestellung 4711'))).toEqual([])
	})

	it('finds a VAT number that does not have the form of its country, and names whose it is', () => {
		const text = pairedUblInvoice.replace('<cbc:CompanyID>DE123456789</cbc:CompanyID>', '<cbc:CompanyID>DE12345678</cbc:CompanyID>').replace('<cbc:CompanyID>DE987654321</cbc:CompanyID>', '<cbc:CompanyID>ATU987654321</cbc:CompanyID>')
		expect(remarks(text)).toEqual(['vatIdForm seller: DE12345678 / DE 9', 'vatIdForm buyer: ATU987654321 / AT U + 8'])
		// a number from outside the EU is not judged
		expect(remarks(pairedUblInvoice.replace('<cbc:CompanyID>DE987654321</cbc:CompanyID>', '<cbc:CompanyID>CHE123456789</cbc:CompanyID>'))).toEqual([])
	})

	it('finds dates that contradict each other', () => {
		expect(remarks(pairedUblInvoice.replace('<cbc:DueDate>2026-12-31</cbc:DueDate>', '<cbc:DueDate>2026-11-30</cbc:DueDate>'))).toEqual(['dueBeforeIssue: 2026-11-30 / 2026-12-01'])
		// read on the day before it is dated
		expect(remarks(pairedUblInvoice, '2026-11-30')).toEqual(['issueInFuture: 2026-12-01 / 2026-11-30'])
		expect(remarks(pairedUblInvoice, '2026-12-01')).toEqual([])
	})

	it('finds a period that ends before it starts, of the invoice and of a line, and concludes nothing from a date the calendar does not have', () => {
		const period = (start: string, end: string) => `<cac:InvoicePeriod><cbc:StartDate>${start}</cbc:StartDate><cbc:EndDate>${end}</cbc:EndDate></cac:InvoicePeriod>`
		const whole = /<cac:InvoicePeriod>[\s\S]*?<\/cac:InvoicePeriod>/
		expect(whole.test(pairedUblInvoice)).toBe(true)
		expect(remarks(pairedUblInvoice.replace(whole, period('2026-11-30', '2026-11-01')))).toEqual(['periodReversed: 2026-11-01 / 2026-11-30'])
		expect(remarks(pairedUblInvoice.replace(whole, period('2026-91-02', '2026-11-01')))).toEqual([])
		const line = pairedUblInvoice.replace('<cbc:Note>Lieferung per Post</cbc:Note>', '<cbc:Note>Lieferung per Post</cbc:Note>').replace(
			'<cac:OrderLineReference><cbc:LineID>3</cbc:LineID></cac:OrderLineReference>',
			`${period('2026-11-20', '2026-11-10')}<cac:OrderLineReference><cbc:LineID>3</cbc:LineID></cac:OrderLineReference>`,
		)
		expect(remarks(line)).toEqual(['periodReversed line 2: 2026-11-10 / 2026-11-20'])
	})
})
