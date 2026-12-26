// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { describe, expect, it } from 'vitest'
import { detect } from '../src/core/detect.ts'
import { parseInvoice, type Invoice } from '../src/core/invoice/index.ts'
import { parseXml } from '../src/core/xml.ts'
import { createFormat, formatAmount, formatDate, formatNumber, formatPercent } from '../src/view/formatting.ts'
import { createPresenter } from '../src/view/invoice-fields.ts'
import { invoiceTextsFor } from '../src/view/invoice-texts.ts'
import { ATTACHMENT_BASE64, pairedCiiInvoice, pairedUblInvoice } from './helpers/invoices.ts'
import { ublCreditNote, ublOrder, zugferd1Invoice } from './helpers/samples.ts'

function read(text: string): Invoice | null {
	const parsed = parseXml(new TextEncoder().encode(text))
	if (!parsed.document) throw new Error(`sample is not well-formed: ${parsed.error}`)
	return parseInvoice(parsed.document, detect(parsed.document))
}

describe('the invoice readers', () => {
	const fromCii = read(pairedCiiInvoice)!
	const fromUbl = read(pairedUblInvoice)!

	it('return the same invoice for the same content in CII and in UBL', () => {
		expect(fromUbl).toEqual(fromCii)
	})

	it('read the head of the invoice', () => {
		expect(fromCii).toMatchObject({
			number: 'R-2026-0815',
			issueDate: '2026-12-01',
			typeCode: '380',
			currency: 'EUR',
			buyerReference: '04011000-12345-03',
			purchaseOrderReference: 'B-4711',
			salesOrderReference: 'A-0042',
			contractReference: 'V-17',
			projectReference: 'P-9',
			period: { start: '2026-11-01', end: '2026-11-30' },
			notes: [{ subject: 'AAI', text: 'Vielen Dank für Ihren Auftrag.' }],
		})
	})

	it('read the parties', () => {
		expect(fromCii.seller).toEqual({
			name: 'Beispiel Lieferant GmbH',
			tradingName: 'Beispiel Handel',
			identifiers: [{ value: 'L-100', scheme: null }],
			legalRegistration: { value: 'HRB 12345', scheme: null },
			vatId: 'DE123456789',
			taxRegistration: '12/345/67890',
			legalInfo: 'Geschäftsführerin: Erika Beispiel',
			electronicAddress: { value: 'rechnung@lieferant.example', scheme: 'EM' },
			address: { lines: ['Musterweg 1', 'Hof 2'], city: 'Musterstadt', postCode: '12345', subdivision: null, country: 'DE' },
			contact: { name: 'Erika Beispiel', phone: '+49 30 1234567', email: 'erika@lieferant.example' },
		})
		expect(fromCii.buyer).toMatchObject({ name: 'Muster Kunde AG', tradingName: null, vatId: 'DE987654321', contact: null })
		expect(fromCii.delivery).toMatchObject({ name: 'Lager Nord', date: '2026-11-28', address: { lines: ['Rampe 3'] } })
	})

	it('read payment, totals and VAT', () => {
		expect(fromCii.payment).toEqual({
			meansCode: '58',
			meansText: 'SEPA-Überweisung',
			remittance: 'R-2026-0815',
			creditTransfers: [{ account: 'DE02120300000000202051', accountName: 'Beispiel Lieferant GmbH', bic: 'BYLADEM1001' }],
			cardNumber: null,
			cardHolder: null,
			mandate: null,
			creditorId: null,
			debitedAccount: null,
			terms: 'Zahlbar innerhalb von 30 Tagen ohne Abzug.',
			dueDate: '2026-12-31',
		})
		expect(fromCii.totals).toMatchObject({
			lineNet: { value: '200.00', currency: 'EUR' },
			allowances: { value: '10.00', currency: 'EUR' },
			charges: null,
			net: { value: '190.00', currency: 'EUR' },
			vat: { value: '36.10', currency: 'EUR' },
			vatInTaxCurrency: null,
			gross: { value: '226.10', currency: 'EUR' },
			due: { value: '226.10', currency: 'EUR' },
		})
		expect(fromCii.vatBreakdown).toEqual([
			{
				taxableAmount: { value: '190.00', currency: 'EUR' },
				taxAmount: { value: '36.10', currency: 'EUR' },
				category: 'S',
				rate: '19',
				exemptionReason: null,
				exemptionReasonCode: null,
			},
		])
		expect(fromCii.allowancesCharges).toMatchObject([
			{ charge: false, amount: { value: '10.00' }, percentage: '5', reason: 'Treuerabatt', reasonCode: '95', vatCategory: 'S' },
		])
	})

	it('read the lines', () => {
		expect(fromCii.lines).toHaveLength(2)
		expect(fromCii.lines[0]).toMatchObject({
			id: '1',
			name: 'Beratung',
			description: 'Beratung vor Ort',
			quantity: { value: '2', unit: 'HUR' },
			netPrice: { value: '80.00', currency: 'EUR' },
			netAmount: { value: '150.00', currency: 'EUR' },
			vatCategory: 'S',
			vatRate: '19',
			sellerItemId: 'B-1',
			allowancesCharges: [{ charge: false, amount: { value: '10.00', currency: 'EUR' }, reason: 'Rabatt' }],
		})
		expect(fromCii.lines[1]).toMatchObject({
			id: '2',
			note: 'Lieferung per Post',
			orderLineReference: '3',
			buyerItemId: 'KH-7',
			standardItemId: { value: '4012345678901', scheme: '0160' },
			classifications: [{ value: '22110000', scheme: 'STI' }],
			originCountry: 'DE',
			attributes: [{ name: 'Einband', value: 'fest' }],
		})
	})

	it('read the attached file', () => {
		expect(fromCii.attachments).toEqual([
			{
				reference: 'ANL-1',
				description: 'Leistungsnachweis',
				uri: null,
				fileName: 'nachweis.txt',
				mimeType: 'text/plain',
				content: ATTACHMENT_BASE64,
			},
		])
	})

	it('read a UBL credit note and a ZUGFeRD 1 invoice as invoices', () => {
		const creditNote = read(ublCreditNote('urn:cen.eu:en16931:2017'))
		expect(creditNote).toMatchObject({ number: 'G-2026-0001', typeCode: '381' })
		expect(read(zugferd1Invoice())).toMatchObject({ number: 'R-2014-0001', typeCode: '380' })
	})

	it('leave other documents alone', () => {
		expect(read(ublOrder())).toBeNull()
		expect(read('<note/>')).toBeNull()
	})
})

describe('formatting', () => {
	// the platform separates amount and currency with a no-break space
	const plain = (text: string): string => text.replace(/[  ]/g, ' ')

	it('writes amounts with two decimal places, and with more where the file has more', () => {
		expect(plain(formatAmount({ value: '1234.5', currency: 'EUR' }, 'de-DE'))).toBe('1.234,50 €')
		expect(plain(formatAmount({ value: '168.1250000000', currency: 'EUR' }, 'de-DE'))).toBe('168,125 €')
		expect(plain(formatAmount({ value: '-10', currency: 'EUR' }, 'en-GB'))).toBe('-€10.00')
		expect(formatAmount({ value: '10', currency: null }, 'de-DE')).toBe('10,00')
	})

	it('shows what it cannot format as it stands', () => {
		expect(formatAmount({ value: 'zehn', currency: 'EUR' }, 'de-DE')).toBe('zehn EUR')
		expect(plain(formatAmount({ value: '10', currency: 'Taler' }, 'de-DE'))).toBe('10,00 Taler')
		expect(formatDate('im Dezember', 'de-DE')).toBe('im Dezember')
		expect(formatNumber('viele', 'de-DE')).toBe('viele')
	})

	it('writes numbers, percentages and dates in the conventions of the language', () => {
		expect(formatNumber('3.0000', 'de-DE')).toBe('3')
		expect(formatNumber('2.50', 'de-DE')).toBe('2,5')
		expect(formatPercent('19.00', 'de-DE')).toBe('19 %')
		expect(formatPercent('7.5', 'en-GB')).toBe('7.5%')
		expect(formatDate('2026-12-01', 'de-DE')).toBe('01.12.2026')
		expect(formatDate('2026-12-01', 'en-GB')).toBe('1 Dec 2026')
	})
})

describe('the invoice view', () => {
	const texts = invoiceTextsFor('de')
	const format = createFormat('de-DE', texts)
	const presenter = createPresenter(texts, format)
	const invoice = read(pairedUblInvoice)!
	const plain = (text: string): string => text.replace(/[  ]/g, ' ')

	it('names the document from its type code', () => {
		expect(presenter.typeLabel(invoice)).toBe('Rechnung')
		expect(presenter.typeLabel({ ...invoice, typeCode: '384' })).toBe('Korrekturrechnung')
		expect(presenter.typeLabel({ ...invoice, typeCode: '999' })).toBeNull()
	})

	it('puts date, due date and amount due first', () => {
		expect(presenter.keyFacts(invoice).map((field) => [field.term, plain(field.value)])).toEqual([
			['BT-2', '01.12.2026'],
			['BT-9', '31.12.2026'],
			['BT-115', '226,10 €'],
		])
	})

	it('lists only the fields that have a value, each with its term number', () => {
		const details = presenter.detailFields(invoice)
		expect(details.map((field) => field.term)).toEqual(['BT-72', 'BG-14', 'BT-10', 'BT-13', 'BT-14', 'BT-12', 'BT-11', 'BT-5'])
		expect(details.find((field) => field.term === 'BG-14')?.value).toBe('01.11.2026 bis 30.11.2026')
	})

	it('numbers the same field differently for seller and buyer', () => {
		const vat = (role: 'seller' | 'buyer') =>
			presenter.partyFields(invoice[role]!, role).find((field) => field.label === 'USt-IdNr.')
		expect(vat('seller')).toMatchObject({ term: 'BT-31', value: 'DE123456789' })
		expect(vat('buyer')).toMatchObject({ term: 'BT-48', value: 'DE987654321' })
	})

	it('names the means of payment and lists the account', () => {
		const fields = presenter.paymentFields(invoice)
		expect(fields[0]).toMatchObject({ term: 'BT-81', value: 'SEPA-Überweisung' })
		expect(fields.find((field) => field.term === 'BT-84')?.value).toBe('DE02120300000000202051')
	})

	it('marks the amount due as the final total', () => {
		const rows = presenter.totalRows(invoice)
		expect(rows.map((row) => row.term)).toEqual(['BT-106', 'BT-107', 'BT-109', 'BT-110', 'BT-112', 'BT-115'])
		expect(rows.filter((row) => row.final).map((row) => row.term)).toEqual(['BT-115'])
	})

	it('writes the lines out as rows of text', () => {
		const rows = presenter.lineRows(invoice)
		expect(rows[0]).toMatchObject({ id: '1', name: 'Beratung', description: 'Beratung vor Ort', quantity: '2 Std.', vat: '19 %' })
		expect(plain(rows[0]!.price)).toBe('80,00 €')
		expect(plain(rows[0]!.amount)).toBe('150,00 €')
		expect(rows[0]!.adjustments.map((entry) => [plain(entry.text), entry.term])).toEqual([['Nachlass, Rabatt: 10,00 €', 'BG-27']])
		expect(rows[1]!.details.map((field) => [field.term, field.value])).toEqual([
			['BT-155', 'H-7'],
			['BT-156', 'KH-7'],
			['BT-157', '4012345678901 (0160)'],
			['BT-158', '22110000 (STI)'],
			['BT-159', 'Deutschland'],
			['BG-32', 'fest'],
			['BT-132', '3'],
			['BT-127', 'Lieferung per Post'],
		])
	})

	it('describes VAT, allowances, units and addresses in words', () => {
		const exempt = { ...invoice, vatBreakdown: [{ ...invoice.vatBreakdown[0]!, category: 'E', rate: '0', exemptionReason: 'Kleinunternehmer' }] }
		expect(presenter.vatRows(exempt)[0]).toMatchObject({ category: 'Steuerbefreit', rate: '0 %', exemption: 'Kleinunternehmer' })
		expect(presenter.allowanceRows(invoice)[0]).toMatchObject({ kind: 'Nachlass', term: 'BG-20', reason: 'Treuerabatt', percent: '5 %', vat: '19 %' })
		expect(format.quantity({ value: '5', unit: 'ZZ' })).toBe('5 ZZ')
		expect(format.period({ start: '2026-11-10', end: '2026-11-10' })).toBe('10.11.2026')
		expect(format.addressLines(invoice.seller!.address!)).toEqual(['Musterweg 1', 'Hof 2', '12345 Musterstadt', 'Deutschland'])
	})
})
