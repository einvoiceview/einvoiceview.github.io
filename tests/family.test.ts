// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { describe, expect, it } from 'vitest'
import { parseCatalogue } from '../src/core/catalogue/index.ts'
import { parseDespatch } from '../src/core/despatch/index.ts'
import { detect } from '../src/core/detect.ts'
import { parseOrder } from '../src/core/order/index.ts'
import { parseXml } from '../src/core/xml.ts'
import { createFormat } from '../src/view/formatting.ts'
import { createPartyPresenter } from '../src/view/invoice-fields.ts'
import { invoiceTextsFor } from '../src/view/invoice-texts.ts'
import { createCataloguePresenter, createDespatchPresenter } from '../src/view/logistics-fields.ts'
import { createOrderPresenter } from '../src/view/order-fields.ts'
import { catalogue, despatchAdvice, orderCancellation, orderResponse } from './helpers/family.ts'
import { fullUblOrder } from './helpers/orders.ts'

function load(text: string) {
	const parsed = parseXml(new TextEncoder().encode(text))
	if (!parsed.document) throw new Error(`sample is not well-formed: ${parsed.error}`)
	return { document: parsed.document, detection: detect(parsed.document) }
}

const texts = invoiceTextsFor('de')
const format = createFormat('de-DE', texts)
// the platform separates amount and currency with a no-break space
const plain = (text: string): string => text.replace(/[  ]/g, ' ')

describe('an order response', () => {
	const { document, detection } = load(orderResponse)
	const response = parseOrder(document, detection)!
	const presenter = createOrderPresenter(texts, format)

	it('is read as an answer to an order', () => {
		expect(detection).toMatchObject({ kind: 'orderResponse', profile: 'Peppol BIS 3 (order response)' })
		expect(response).toMatchObject({
			kind: 'orderResponse',
			number: 'AB-2026-0042',
			issueDate: '2026-12-02',
			responseCode: 'CA',
			salesOrderReference: 'AU-7001',
			referencedOrder: 'A-2026-0042',
			delivery: { period: { start: '2026-12-15', end: '2026-12-17' } },
			notes: [{ text: 'Position 2 wird durch den Nachfolgeartikel ersetzt.' }],
		})
	})

	it('reads what happened to each line', () => {
		expect(response.lines).toMatchObject([
			{ id: '1', statusCode: '5', orderLineReference: '1', substitute: null, backorderQuantity: null },
			{
				id: '2',
				statusCode: '3',
				orderLineReference: '2',
				quantity: { value: '8', unit: 'C62' },
				backorderQuantity: { value: '2', unit: 'C62' },
				substitute: { name: 'Montagesatz Plus', sellerItemId: 'MS-2' },
			},
		])
	})

	it('states the answer first, and the delivery as a promise', () => {
		expect(presenter.typeLabel(response)).toBeNull()
		expect(presenter.keyFacts(response).map((field) => [field.label, field.value])).toEqual([
			['Status', 'Bestellung unter Vorbehalt angenommen'],
			['Bestelldatum', '02.12.2026'],
			['Zugesagter Liefertermin', '15.12.2026 bis 17.12.2026'],
		])
		expect(presenter.lineRows(response)[1]!.details.map((field) => [field.label, field.value])).toEqual([
			['Status', 'Position geändert'],
			['Bestellposition', '2'],
			['Rückstand', '2 Stück'],
			['Ersatzartikel', 'Montagesatz Plus, MS-2'],
		])
	})

	it('heads a party that has only an identifier with that identifier', () => {
		const parties = createPartyPresenter(texts, format)
		expect(parties.partyHeading(response.seller!)).toBe('Beispiel Lieferant GmbH')
		expect(parties.partyHeading(response.buyer!)).toBe('4012345000009 (0088)')
	})
})

describe('the other documents built like an order', () => {
	it('reads an order cancellation with its reason and the order it withdraws', () => {
		const { document, detection } = load(orderCancellation)
		expect(parseOrder(document, detection)).toMatchObject({
			kind: 'orderCancellation',
			number: 'ST-2026-0003',
			referencedOrder: 'A-2026-0042',
			notes: [{ text: 'Der Bedarf ist entfallen.' }],
			buyer: { name: 'Muster Kunde AG' },
			lines: [],
		})
	})

	it('tells an order agreement from an order response by its specification', () => {
		const agreement = orderResponse.replace(':order_response:3', ':order_agreement:3')
		const { document, detection } = load(agreement)
		expect(detection).toMatchObject({ kind: 'orderAgreement', profile: 'Peppol BIS 3 (order agreement)' })
		expect(parseOrder(document, detection)?.kind).toBe('orderAgreement')
	})

	it('keeps naming a plain order by its type code', () => {
		const { document, detection } = load(fullUblOrder)
		const order = parseOrder(document, detection)!
		expect(order.kind).toBe('order')
		expect(createOrderPresenter(texts, format).typeLabel(order)).toBe('Bestellung')
	})
})

describe('a despatch advice', () => {
	const { document, detection } = load(despatchAdvice)
	const despatch = parseDespatch(document, detection)!
	const presenter = createDespatchPresenter(texts, format)

	it('is read with its parties, its shipment and its lines', () => {
		expect(despatch).toMatchObject({
			number: 'LA-2026-0100',
			issueDate: '2026-12-14',
			orderReference: 'A-2026-0042',
			notes: [{ text: 'Anlieferung nur werktags.' }],
			supplier: { name: 'Beispiel Lieferant GmbH', address: { city: 'Musterstadt' } },
			recipient: { name: 'Muster Kunde AG', address: { city: 'Kundenhausen' } },
			shipment: {
				// "NA" stands where a shipment has no identifier
				id: null,
				carrier: 'Schnell Spedition',
				trackingId: 'TR-998877',
				despatchDate: '2026-12-14',
				deliveryPeriod: { start: '2026-12-16', end: '2026-12-16' },
				grossWeight: { value: '23.5', unit: 'KGM' },
				handlingUnits: ['340123450000000018'],
			},
		})
		expect(despatch.lines).toMatchObject([
			{
				id: '1',
				name: 'Montagesatz Plus',
				sellerItemId: 'MS-2',
				deliveredQuantity: { value: '8', unit: 'C62' },
				outstandingQuantity: { value: '2', unit: 'C62' },
				outstandingReason: 'Nachlieferung in KW 2',
				orderLineReference: '2',
				lotNumber: 'L-77',
				serialNumber: 'SN-1',
				bestBefore: '2028-06-30',
			},
		])
	})

	it('is shown with despatch date, expected delivery and the shipment details', () => {
		expect(presenter.keyFacts(despatch).map((field) => [field.label, field.value])).toEqual([
			['Datum', '14.12.2026'],
			['Versanddatum', '14.12.2026'],
			['Voraussichtliche Lieferung', '16.12.2026'],
		])
		expect(presenter.detailFields(despatch).map((field) => [field.label, field.value])).toEqual([
			['Bezug auf Bestellung', 'A-2026-0042'],
			['Sendungsnummer', 'TR-998877'],
			['Frachtführer', 'Schnell Spedition'],
			['Bruttogewicht', '23,5 kg'],
			['Packstücke', '340123450000000018'],
		])
		expect(presenter.rows(despatch)[0]).toMatchObject({ id: '1', name: 'Montagesatz Plus', delivered: '8 Stück', outstanding: '2 Stück' })
		expect(presenter.rows(despatch)[0]!.details.map((field) => field.label)).toEqual([
			'Bestellposition',
			'Artikelnummer',
			'Charge',
			'Seriennummer',
			'Mindestens haltbar bis',
			'Grund',
		])
	})

	it('is not taken for an order, and an order is not taken for a despatch advice', () => {
		expect(parseOrder(document, detection)).toBeNull()
		const order = load(fullUblOrder)
		expect(parseDespatch(order.document, order.detection)).toBeNull()
		expect(parseCatalogue(order.document, order.detection)).toBeNull()
	})
})

describe('a catalogue', () => {
	const { document, detection } = load(catalogue)
	const read = parseCatalogue(document, detection)!
	const presenter = createCataloguePresenter(texts, format)

	it('is read with its parties, its validity and its items', () => {
		expect(read).toMatchObject({
			number: 'KAT-2027',
			name: 'Frühjahrskatalog 2027',
			issueDate: '2026-12-20',
			version: '3',
			validity: { start: '2027-01-01', end: '2027-06-30' },
			provider: { name: 'Beispiel Lieferant GmbH' },
			receiver: { name: 'Muster Kunde AG' },
		})
		expect(read.lines).toMatchObject([
			{
				id: '1',
				name: 'Montagesatz Plus',
				description: 'Montagesatz mit Schrauben und Dübeln',
				orderable: true,
				orderableUnit: 'XBX',
				contentQuantity: { value: '12', unit: 'C62' },
				minimumOrderQuantity: { value: '2', unit: 'XBX' },
				price: { value: '59.40', currency: 'EUR' },
				leadTime: { value: '3', unit: 'DAY' },
				manufacturer: 'Hersteller AG',
				manufacturerItemId: 'H-5001',
				brand: 'Beispielmarke',
				keywords: ['Montage'],
				vatCategory: 'S',
				vatRate: '19',
			},
		])
	})

	it('is shown with unit, price and what is known about each item', () => {
		expect(presenter.keyFacts(read).map((field) => [field.label, field.value])).toEqual([
			['Datum', '20.12.2026'],
			['Version', '3'],
			['Gültig', '01.01.2027 bis 30.06.2027'],
		])
		const row = presenter.rows(read, 10)[0]!
		expect(row).toMatchObject({ id: '1', name: 'Montagesatz Plus', unit: 'Kartons', priceNote: '', vat: '19 %' })
		expect(plain(row.price)).toBe('59,40 €')
		expect(row.details.map((field) => [field.label, field.value])).toEqual([
			['Artikelnummer', 'MS-2'],
			['Hersteller', 'Hersteller AG'],
			['Herstellernummer', 'H-5001'],
			['Marke', 'Beispielmarke'],
			['Inhalt', '12 Stück'],
			['Mindestbestellmenge', '2 Kartons'],
			['Lieferzeit', '3 Tage'],
			['Bestellbar', 'ja'],
			['Stichwörter', 'Montage'],
		])
	})

	it('shows no more lines than asked for', () => {
		const many = { ...read, lines: Array.from({ length: 5 }, () => read.lines[0]!) }
		expect(presenter.rows(many, 3)).toHaveLength(3)
	})
})
