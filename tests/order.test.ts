// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { detect } from '../src/core/detect.ts'
import { loadFile } from '../src/core/load.ts'
import { parseOrder, type Order } from '../src/core/order/index.ts'
import { parseXml } from '../src/core/xml.ts'
import { createFormat } from '../src/view/formatting.ts'
import { invoiceTextsFor } from '../src/view/invoice-texts.ts'
import { createOrderPresenter } from '../src/view/order-fields.ts'
import { pairedUblInvoice } from './helpers/invoices.ts'
import { fullUblOrder, orderX } from './helpers/orders.ts'
import { buildPdf } from './helpers/pdf.ts'

function read(text: string): Order | null {
	const parsed = parseXml(new TextEncoder().encode(text))
	if (!parsed.document) throw new Error(`sample is not well-formed: ${parsed.error}`)
	return parseOrder(parsed.document, detect(parsed.document))
}

// the platform separates amount and currency with a no-break space
const plain = (text: string): string => text.replace(/[  ]/g, ' ')

describe('the UBL order reader', () => {
	const order = read(fullUblOrder)!

	it('reads the head of the order', () => {
		expect(order).toMatchObject({
			number: 'A-2026-0042',
			issueDate: '2026-12-01',
			typeCode: '220',
			currency: 'EUR',
			validUntil: '2026-12-31',
			paymentTerms: '30 Tage netto',
			delivery: { name: 'Muster Kunde AG, Lager Nord', address: null, period: null },
		})
	})

	it('reads buyer and seller with address, VAT number and contact', () => {
		expect(order.buyer).toMatchObject({
			name: 'Muster Kunde AG',
			vatId: 'DE987654321',
			electronicAddress: { value: 'DE987654321', scheme: '9930' },
			address: { lines: ['Kundenstraße 5'], city: 'Kundenhausen', postCode: '54321', country: 'DE' },
			contact: { name: 'Max Muster', phone: '+49 30 1234567', email: 'kontakt@firma.example' },
		})
		expect(order.seller?.name).toBe('Beispiel Lieferant GmbH')
	})

	it('reads the lines with their discount', () => {
		expect(order.lines).toHaveLength(2)
		expect(order.lines[0]).toMatchObject({
			id: '1',
			name: 'Beispielartikel',
			description: 'Beispielartikel in Blau',
			sellerItemId: 'A-100',
			quantity: { value: '3.0', unit: 'C62' },
			netPrice: { value: '50.00', currency: 'EUR' },
			netAmount: { value: '135.00', currency: 'EUR' },
			vatCategory: 'S',
			vatRate: '19.0',
			allowancesCharges: [{ charge: false, reasonCode: '95', reason: null, amount: { value: '15.00', currency: 'EUR' } }],
			deliveryPeriod: null,
			partialDelivery: null,
		})
	})

	it('reads VAT and the anticipated totals', () => {
		expect(order.vatBreakdown).toMatchObject([
			{ taxableAmount: { value: '270.00' }, taxAmount: { value: '51.30' }, category: 'S', rate: '19.0' },
		])
		expect(order.totals).toMatchObject({
			lineNet: { value: '270.00', currency: 'EUR' },
			net: { value: '270.00', currency: 'EUR' },
			vat: { value: '51.30', currency: 'EUR' },
			gross: { value: '321.30', currency: 'EUR' },
			due: { value: '321.30', currency: 'EUR' },
		})
	})
})

describe('the Order-X reader', () => {
	const order = read(orderX)!

	it('reads the head, the references and the parties', () => {
		expect(order).toMatchObject({
			number: 'B-2026-0007',
			issueDate: '2026-12-05',
			typeCode: '220',
			currency: 'EUR',
			customerReference: 'KST 4711',
			quotationReference: 'ANG-33',
			deliveryTerms: 'DAP, frei Haus',
			paymentTerms: '30 Tage netto',
			notes: [{ subject: null, text: 'Bitte die Lieferung avisieren.' }],
			seller: { name: 'Beispiel Lieferant GmbH' },
			buyer: { name: 'Muster Kunde AG', address: { city: 'Kundenhausen' } },
		})
	})

	it('reads when delivery is asked for, as a period and as a single day', () => {
		expect(order.delivery).toMatchObject({ name: 'Lager Nord', period: { start: '2026-12-15', end: '2026-12-19' } })
		expect(order.lines[0]).toMatchObject({
			quantity: { value: '4', unit: 'C62' },
			deliveryPeriod: { start: '2026-12-18', end: '2026-12-18' },
			partialDelivery: false,
			netAmount: { value: '200.00', currency: 'EUR' },
		})
	})

	it('reads the totals of an order that states no amount to pay', () => {
		expect(order.totals).toMatchObject({ gross: { value: '238.00', currency: 'EUR' }, due: null })
	})
})

describe('parseOrder', () => {
	it('leaves invoices and other documents alone', () => {
		expect(read(pairedUblInvoice)).toBeNull()
		expect(read('<note/>')).toBeNull()
	})
})

describe('the order view', () => {
	const texts = invoiceTextsFor('de')
	const presenter = createOrderPresenter(texts, createFormat('de-DE', texts))
	const order = read(fullUblOrder)!
	const fromOrderX = read(orderX)!

	it('names the document and puts date, validity and total first', () => {
		expect(presenter.typeLabel(order)).toBe('Bestellung')
		expect(presenter.keyFacts(order).map((field) => [field.label, plain(field.value)])).toEqual([
			['Bestelldatum', '01.12.2026'],
			['Gültig bis', '31.12.2026'],
			['Gesamtbetrag', '321,30 €'],
		])
		expect(presenter.keyFacts(fromOrderX).map((field) => [field.label, plain(field.value)])).toEqual([
			['Bestelldatum', '05.12.2026'],
			['Gewünschter Liefertermin', '15.12.2026 bis 19.12.2026'],
			['Gesamtbetrag', '238,00 €'],
		])
	})

	it('writes the lines out, with the discount named from its code', () => {
		const rows = presenter.lineRows(order)
		expect(rows[0]).toMatchObject({ id: '1', name: 'Beispielartikel', quantity: '3 Stück', vat: '19 %' })
		expect(plain(rows[0]!.amount)).toBe('135,00 €')
		expect(rows[0]!.adjustments.map((entry) => [plain(entry.text), entry.term])).toEqual([['Nachlass, Rabatt: 15,00 €', '']])
		expect(rows[1]).toMatchObject({ quantity: '1,5 Tage' })
		expect(rows[0]!.details).toEqual([{ label: 'Artikelnummer', term: '', value: 'A-100' }])
	})

	it('leaves out a description that repeats the name, and totals that are zero', () => {
		const rows = presenter.lineRows(order)
		expect(rows.map((row) => row.description)).toEqual(['Beispielartikel in Blau', ''])
		const numbered = { ...order, lines: [{ ...order.lines[0]!, description: '[A-100] Beispielartikel' }] }
		expect(presenter.lineRows(numbered)[0]!.description).toBe('')
		// the sample states 0.00 as paid and as rounding
		expect(presenter.totalRows(order).map((row) => row.label)).toEqual([
			'Summe der Positionen',
			'Gesamtbetrag netto',
			'Umsatzsteuer',
			'Gesamtbetrag brutto',
			'Voraussichtlicher Zahlbetrag',
		])
	})

	it('shows a single requested day as that day, and whether parts may be delivered', () => {
		const details = presenter.lineRows(fromOrderX)[0]!.details
		expect(details).toContainEqual({ label: 'Liefertermin', term: '', value: '18.12.2026' })
		expect(details).toContainEqual({ label: 'Teillieferung', term: '', value: 'nicht erlaubt' })
	})

	it('ends the totals with the amount to pay, or with the total where none is stated', () => {
		const final = (rows: { label: string; final: boolean }[]) => rows.filter((row) => row.final).map((row) => row.label)
		expect(final(presenter.totalRows(order))).toEqual(['Voraussichtlicher Zahlbetrag'])
		expect(final(presenter.totalRows(fromOrderX))).toEqual(['Gesamtbetrag brutto'])
		expect(presenter.totalRows(order).every((row) => row.term === '')).toBe(true)
	})
})

describe('loadFile', () => {
	it('reads the order out of a PDF, ready to be shown as a document', async () => {
		const pdf = buildPdf([{ name: 'A-2026-0042_ubl_bis3.xml', content: fullUblOrder }], { nestedNameTree: true })
		const file = await loadFile('angebot.pdf', pdf, () => Promise.resolve(pdfjs))
		const entry = file.entries[file.preferred]!
		expect(entry.invoice).toBeNull()
		expect(entry.order).toMatchObject({ number: 'A-2026-0042', lines: [{ id: '1' }, { id: '2' }] })
	})
})
