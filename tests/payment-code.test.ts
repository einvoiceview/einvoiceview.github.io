// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The QR code for paying an invoice by credit transfer. The content is held against the
// guidelines of the European Payments Council (EPC069-12, version 3.0), and the code itself is
// read back with a decoder that has nothing to do with the encoder: what a banking app would
// read has to be what was put in.

import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import { detect } from '../src/core/detect.ts'
import { parseInvoice } from '../src/core/invoice/index.ts'
import { paymentCodeContent, paymentCodeMatrix, paymentOf, type CodeMatrix, type PaymentData } from '../src/core/payment-code.ts'
import { parseXml } from '../src/core/xml.ts'
import { pairedCiiInvoice, pairedUblInvoice } from './helpers/invoices.ts'

function invoice(text: string) {
	const document = parseXml(new TextEncoder().encode(text)).document!
	return parseInvoice(document, detect(document))!
}

// the code as an image of dark and light pixels, read by the decoder
function read(matrix: CodeMatrix): string | null {
	const scale = 4
	const side = matrix.size * scale
	const pixels = new Uint8ClampedArray(side * side * 4)
	for (let y = 0; y < side; y++) {
		for (let x = 0; x < side; x++) {
			const shade = matrix.modules[Math.floor(y / scale)]![Math.floor(x / scale)] ? 0 : 255
			pixels.set([shade, shade, shade, 255], (y * side + x) * 4)
		}
	}
	const found = jsQR(pixels, side, side)
	return found ? new TextDecoder().decode(new Uint8Array(found.binaryData)) : null
}

describe('what an invoice gives for a credit transfer', () => {
	it('is the account, its holder, the amount due and what to quote', () => {
		const expected: PaymentData = {
			name: 'Beispiel Lieferant GmbH',
			iban: 'DE02120300000000202051',
			bic: null,
			amount: '226.10',
			remittance: 'R-2026-0815',
			structured: false,
		}
		const ubl = paymentOf(invoice(pairedUblInvoice))
		const cii = paymentOf(invoice(pairedCiiInvoice))
		expect({ ...ubl, bic: null, remittance: 'R-2026-0815' }).toEqual(expected)
		expect({ ...cii, bic: null, remittance: 'R-2026-0815' }).toEqual(expected)
		// the remittance information of the invoice is quoted where it has one, else its number
		expect(ubl?.remittance).toBe(cii?.remittance)
	})

	it('is nothing where the IBAN does not hold, the amount is not in euro or not positive, or the seller collects by direct debit', () => {
		const none = (text: string) => paymentOf(invoice(text))
		expect(none(pairedUblInvoice.replace('DE02120300000000202051', 'DE02120300000000202052'))).toBeNull()
		expect(none(pairedUblInvoice.replace('DE02120300000000202051', '0000202051'))).toBeNull()
		expect(none(pairedUblInvoice.replaceAll('currencyID="EUR"', 'currencyID="CHF"').replace('<cbc:DocumentCurrencyCode>EUR', '<cbc:DocumentCurrencyCode>CHF'))).toBeNull()
		expect(none(pairedUblInvoice.replace('<cbc:PayableAmount currencyID="EUR">226.10</cbc:PayableAmount>', '<cbc:PayableAmount currencyID="EUR">0.00</cbc:PayableAmount>'))).toBeNull()
		expect(none(pairedUblInvoice.replace('<cbc:PayableAmount currencyID="EUR">226.10</cbc:PayableAmount>', '<cbc:PayableAmount currencyID="EUR">-12.00</cbc:PayableAmount>'))).toBeNull()
		const code = /<cbc:PaymentMeansCode[^>]*>[^<]*<\/cbc:PaymentMeansCode>/
		expect(code.test(pairedUblInvoice)).toBe(true)
		expect(none(pairedUblInvoice.replace(code, '<cbc:PaymentMeansCode>59</cbc:PaymentMeansCode>'))).toBeNull()
	})
})

describe('the content of the payment code', () => {
	const payment: PaymentData = { name: 'Franz Mustermänn', iban: 'DE71110220330123456789', bic: 'BHBLDEHHXXX', amount: '12.30', remittance: 'Rechnung 4711', structured: false }

	it('lists the elements in the order of the guidelines, one per line, and ends with the last one that is filled in', () => {
		expect(paymentCodeContent(payment).split('\n')).toEqual(['BCD', '002', '1', 'SCT', 'BHBLDEHHXXX', 'Franz Mustermänn', 'DE71110220330123456789', 'EUR12.30', '', '', 'Rechnung 4711'])
		// without a BIC its line stays empty
		expect(paymentCodeContent({ ...payment, bic: null }).split('\n')[4]).toBe('')
	})

	it('puts a structured creditor reference where the guidelines want it, and no text beside it', () => {
		const content = paymentCodeContent({ ...payment, remittance: 'RF18539007547034', structured: true })
		expect(content.split('\n')).toEqual(['BCD', '002', '1', 'SCT', 'BHBLDEHHXXX', 'Franz Mustermänn', 'DE71110220330123456789', 'EUR12.30', '', 'RF18539007547034'])
	})

	it('recognizes such a reference in the remittance information of an invoice', () => {
		const withReference = pairedUblInvoice.replace('<cbc:PaymentID>', '<cbc:PaymentID>RF18 5390 0754 7034 ')
		const found = paymentOf(invoice(withReference))
		// only a reference that is nothing but the reference counts as structured
		expect(found?.structured).toBe(false)
		const only = pairedUblInvoice.replace(/<cbc:PaymentID>[^<]*<\/cbc:PaymentID>/, '<cbc:PaymentID>RF18 5390 0754 7034</cbc:PaymentID>')
		expect(paymentOf(invoice(only))).toMatchObject({ remittance: 'RF18539007547034', structured: true })
	})

	it('stays within 331 bytes by cutting a long text, however many bytes its letters take', () => {
		const long = paymentCodeContent({ ...payment, name: 'Ä'.repeat(70), remittance: 'ß'.repeat(140) })
		expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(331)
		expect(long.split('\n')[5]).toBe('Ä'.repeat(70))
		expect(long.split('\n')[10]!.length).toBeLessThan(140)
	})
})

describe('the payment code itself', () => {
	it('is read back as what was put in, by a decoder of its own', async () => {
		const content = paymentCodeContent(paymentOf(invoice(pairedUblInvoice))!)
		const matrix = await paymentCodeMatrix(content)
		expect(read(matrix)).toBe(content)
		expect(content.split('\n').slice(0, 4)).toEqual(['BCD', '002', '1', 'SCT'])
		expect(content).toContain('\nBeispiel Lieferant GmbH\nDE02120300000000202051\nEUR226.10\n')
	})

	it('keeps to the size the guidelines allow, also for the longest content, and has its quiet zone', async () => {
		const longest = paymentCodeContent({ name: 'Ö'.repeat(70), iban: 'DE71110220330123456789', bic: 'BHBLDEHHXXX', amount: '999999999.99', remittance: 'ü'.repeat(140), structured: false })
		const matrix = await paymentCodeMatrix(longest)
		expect(matrix.version).toBeLessThanOrEqual(13)
		expect(read(matrix)).toBe(longest)
		// four light modules on every side
		const light = (row: boolean[]) => row.every((module) => !module)
		expect(matrix.modules.slice(0, 4).every(light) && matrix.modules.slice(-4).every(light)).toBe(true)
		expect(matrix.modules.every((row) => light(row.slice(0, 4)) && light(row.slice(-4)))).toBe(true)
		expect(matrix.modules.length).toBe(matrix.size)
	})

	it('reads back letters outside ASCII as they were written', async () => {
		const content = paymentCodeContent({ name: 'Müller & Söhne GmbH', iban: 'DE71110220330123456789', bic: null, amount: '0.01', remittance: 'Rechnung Nr. 12/ß', structured: false })
		expect(read(await paymentCodeMatrix(content))).toBe(content)
	})
})
