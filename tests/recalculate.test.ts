// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The viewer's own recalculation of an invoice. The cases are the ones where systems come to
// different cents: a quarter of an hour at 80.50 is 20.125, and it matters whether a system
// rounds each line before it adds them up, and whether it rounds the VAT once or line by line.

import { describe, expect, it } from 'vitest'
import { add, divide, equal, isRoundingOf, multiply, parseExact, round, subtract, sum, toFixed } from '../src/core/decimal.ts'
import { detect } from '../src/core/detect.ts'
import { parseInvoice } from '../src/core/invoice/index.ts'
import { recalculate, scopeOf, scopeOfOrder, type Difference } from '../src/core/invoice/recalculate.ts'
import { parseOrder } from '../src/core/order/index.ts'
import { parseXml } from '../src/core/xml.ts'
import { fullUblOrder } from './helpers/orders.ts'
import { ciiInvoice } from './helpers/samples.ts'

const exact = (text: string) => parseExact(text)!

describe('exact arithmetic', () => {
	it('reads a decimal as written and nothing else', () => {
		expect(toFixed(exact('20.125'), 3)).toBe('20.125')
		expect(toFixed(exact('-0.5'), 1)).toBe('-0.5')
		expect(toFixed(exact(' 12 '), 0)).toBe('12')
		expect(toFixed(exact('.5'), 1)).toBe('0.5')
		for (const text of ['', '.', 'abc', '1e3', '1,5', '1.2.3', '--1']) expect(parseExact(text)).toBeNull()
		expect(parseExact(null)).toBeNull()
	})

	it('adds, subtracts, multiplies and divides without an error of its own', () => {
		expect(equal(add(exact('0.1'), exact('0.2')), exact('0.3'))).toBe(true)
		expect(equal(subtract(exact('18310.63'), exact('17808.00')), exact('502.63'))).toBe(true)
		expect(equal(multiply(exact('0.25'), exact('80.50')), exact('20.125'))).toBe(true)
		expect(equal(sum([exact('20.13'), exact('20.13'), exact('20.13')]), exact('60.39'))).toBe(true)
		// a third is no decimal, and three thirds are one all the same
		const third = divide(exact('1'), exact('3'))!
		expect(equal(multiply(third, exact('3')), exact('1'))).toBe(true)
		expect(divide(exact('1'), exact('0'))).toBeNull()
		expect(toFixed(divide(exact('10'), exact('-4'))!, 1)).toBe('-2.5')
	})

	it('rounds a half away from zero, and names the other neighbour of a half', () => {
		const half = round(exact('20.125'), 2)
		expect(toFixed(half.value, 2)).toBe('20.13')
		expect(toFixed(half.other!, 2)).toBe('20.12')
		expect(isRoundingOf(exact('20.13'), half)).toBe(true)
		expect(isRoundingOf(exact('20.12'), half)).toBe(true)
		expect(isRoundingOf(exact('20.14'), half)).toBe(false)
		expect(round(exact('20.124'), 2).other).toBeNull()
		expect(toFixed(round(exact('20.124'), 2).value, 2)).toBe('20.12')
		expect(toFixed(round(exact('-20.125'), 2).value, 2)).toBe('-20.13')
		expect(toFixed(round(exact('48.3385'), 2).value, 2)).toBe('48.34')
		expect(toFixed(exact('7'), 2)).toBe('7.00')
		expect(toFixed(exact('-0.004'), 2)).toBe('0.00')
	})
})

interface Line {
	quantity: string
	price: string
	net: string
	rate?: string
	/** The quantity the price is for, where it is not one. */
	per?: string
	allowance?: string
	charge?: string
}

interface Totals {
	lines: string
	net: string
	vat: string
	gross: string
	due: string
	allowances?: string
	charges?: string
	paid?: string
}

const amount = (name: string, value: string | undefined) => (value === undefined ? '' : `<cbc:${name} currencyID="EUR">${value}</cbc:${name}>`)
const category = (rate: string) => `<cbc:ID>S</cbc:ID><cbc:Percent>${rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>`

// a UBL invoice with these lines, this VAT breakdown and these totals, and nothing else
function ubl(
	lines: Line[],
	breakdown: { taxable: string; tax: string; rate: string }[],
	totals: Totals,
	options: { specification?: string; documentAllowance?: string } = {},
): string {
	const part = (charge: boolean, value: string, rate?: string) =>
		`<cac:AllowanceCharge><cbc:ChargeIndicator>${charge}</cbc:ChargeIndicator>${amount('Amount', value)}${
			rate === undefined ? '' : `<cac:TaxCategory>${category(rate)}</cac:TaxCategory>`
		}</cac:AllowanceCharge>`
	return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
	<cbc:CustomizationID>${options.specification ?? 'urn:cen.eu:en16931:2017'}</cbc:CustomizationID>
	<cbc:ID>N-1</cbc:ID>
	<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
	<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
	${options.documentAllowance === undefined ? '' : part(false, options.documentAllowance, '19')}
	<cac:TaxTotal>${amount('TaxAmount', totals.vat)}${breakdown
		.map((entry) => `<cac:TaxSubtotal>${amount('TaxableAmount', entry.taxable)}${amount('TaxAmount', entry.tax)}<cac:TaxCategory>${category(entry.rate)}</cac:TaxCategory></cac:TaxSubtotal>`)
		.join('')}</cac:TaxTotal>
	<cac:LegalMonetaryTotal>${amount('LineExtensionAmount', totals.lines)}${amount('TaxExclusiveAmount', totals.net)}${amount('TaxInclusiveAmount', totals.gross)}${amount(
		'AllowanceTotalAmount',
		totals.allowances,
	)}${amount('ChargeTotalAmount', totals.charges)}${amount('PrepaidAmount', totals.paid)}${amount('PayableAmount', totals.due)}</cac:LegalMonetaryTotal>
	${lines
		.map(
			(line, index) => `<cac:InvoiceLine><cbc:ID>${index + 1}</cbc:ID><cbc:InvoicedQuantity unitCode="HUR">${line.quantity}</cbc:InvoicedQuantity>${amount('LineExtensionAmount', line.net)}${
				line.allowance === undefined ? '' : part(false, line.allowance)
			}${line.charge === undefined ? '' : part(true, line.charge)}<cac:Item><cbc:Name>Leistung</cbc:Name><cac:ClassifiedTaxCategory>${category(line.rate ?? '19')}</cac:ClassifiedTaxCategory></cac:Item><cac:Price>${amount(
				'PriceAmount',
				line.price,
			)}${line.per === undefined ? '' : `<cbc:BaseQuantity unitCode="HUR">${line.per}</cbc:BaseQuantity>`}</cac:Price></cac:InvoiceLine>`,
		)
		.join('\n\t')}
</Invoice>`
}

function check(text: string) {
	const parsed = parseXml(new TextEncoder().encode(text))
	if (!parsed.document) throw new Error(`not well-formed: ${parsed.error}`)
	const detection = detect(parsed.document)
	const invoice = parseInvoice(parsed.document, detection)
	if (!invoice) throw new Error('not read as an invoice')
	return recalculate(invoice, scopeOf(detection))
}

const short = (differences: Difference[]) => differences.map((entry) => `${entry.kind}${entry.line ? ` ${entry.line}` : ''}: ${entry.stated} stated, ${entry.calculated} calculated, ${entry.difference}`)

describe('the recalculation of an invoice', () => {
	// three quarters of an hour at 80.50: each line is 20.125 and prints as 20.13
	const quarters: Line[] = [1, 2, 3].map(() => ({ quantity: '0.25', price: '80.50', net: '20.13' }))

	it('finds every amount right where each line is rounded, the lines are added up and the VAT is taken once', () => {
		const result = check(ubl(quarters, [{ taxable: '60.39', tax: '11.47', rate: '19' }], { lines: '60.39', net: '60.39', vat: '11.47', gross: '71.86', due: '71.86' }))
		expect(result).toEqual({ checked: 10, differences: [], scope: 'full' })
	})

	it('finds the cent that is lost where unrounded lines are added up and the sum is rounded', () => {
		// 3 x 20.125 = 60.375, rounded 60.38: one cent below the sum of the printed lines
		const result = check(ubl(quarters, [{ taxable: '60.38', tax: '11.47', rate: '19' }], { lines: '60.38', net: '60.38', vat: '11.47', gross: '71.85', due: '71.85' }))
		expect(short(result.differences)).toEqual([
			'lineSum: 60.38 stated, 60.39 calculated, -0.01',
			'taxableAmount: 60.38 stated, 60.39 calculated, -0.01',
		])
		expect(result.differences[1]).toMatchObject({ rate: '19', category: 'S' })
	})

	it('takes a half cent rounded either way as right, and nothing further off', () => {
		const line = (net: string) => check(ubl([{ quantity: '0.25', price: '80.50', net }], [{ taxable: net, tax: '3.82', rate: '19' }], { lines: net, net, vat: '3.82', gross: '0', due: '0' }))
		const lineNet = (net: string) => short(line(net).differences.filter((entry) => entry.kind === 'lineNet'))
		expect(lineNet('20.13')).toEqual([])
		expect(lineNet('20.12')).toEqual([])
		expect(lineNet('20.14')).toEqual(['lineNet 1: 20.14 stated, 20.13 calculated, 0.01'])
		expect(lineNet('20.11')).toEqual(['lineNet 1: 20.11 stated, 20.13 calculated, -0.02'])
	})

	it('finds a line whose amount is not quantity times price, which no rule of EN 16931 looks at', () => {
		// 245 days at 0.1973 are 48.3385: 48.34, not 48.33
		const result = check(ubl([{ quantity: '245', price: '0.1973', net: '48.33' }], [{ taxable: '48.33', tax: '9.18', rate: '19' }], { lines: '48.33', net: '48.33', vat: '9.18', gross: '57.51', due: '57.51' }))
		expect(short(result.differences)).toEqual(['lineNet 1: 48.33 stated, 48.34 calculated, -0.01'])
	})

	it('counts the price for the quantity it is given for, and the allowances and charges of a line', () => {
		const lines: Line[] = [
			{ quantity: '250', price: '12.40', per: '100', net: '31.00' },
			{ quantity: '2', price: '80.00', allowance: '10.00', charge: '2.50', net: '152.50' },
		]
		const totals = { lines: '183.50', net: '183.50', vat: '34.87', gross: '218.37', due: '218.37' }
		expect(check(ubl(lines, [{ taxable: '183.50', tax: '34.87', rate: '19' }], totals)).differences).toEqual([])
		// without the unit of the price the first line would be 3100.00
		const wrong = check(ubl([{ ...lines[0]!, net: '3100.00' }, lines[1]!], [{ taxable: '183.50', tax: '34.87', rate: '19' }], totals))
		expect(short(wrong.differences).slice(0, 1)).toEqual(['lineNet 1: 3100.00 stated, 31.00 calculated, 3069.00'])
	})

	it('says when the VAT of a rate is the sum of the VAT of each line, where once on the sum gives another cent', () => {
		// six lines of 237.50 and one of 118.75: 19 % of 1543.75 is 293.31, line by line it is 6 x 45.13 + 22.56 = 293.34
		const lines: Line[] = [...[1, 2, 3, 4, 5, 6].map(() => ({ quantity: '2', price: '118.75', net: '237.50' })), { quantity: '1', price: '118.75', net: '118.75' }]
		const invoice = (tax: string, gross: string) => check(ubl(lines, [{ taxable: '1543.75', tax, rate: '19' }], { lines: '1543.75', net: '1543.75', vat: tax, gross, due: gross }))
		expect(invoice('293.31', '1837.06').differences).toEqual([])
		const perLine = invoice('293.34', '1837.09').differences
		expect(short(perLine)).toEqual(['vatAmount: 293.34 stated, 293.31 calculated, 0.03'])
		expect(perLine[0]).toMatchObject({ rate: '19', lineByLine: true })
		// an amount that neither way of calculating gives carries no such remark
		expect(invoice('293.40', '1837.15').differences[0]).toMatchObject({ kind: 'vatAmount', lineByLine: false })
	})

	it('finds a VAT amount a few cents off although every total follows it, which the rules of EN 16931 let pass', () => {
		const result = check(ubl([{ quantity: '2', price: '95.00', net: '190.00' }], [{ taxable: '190.00', tax: '36.13', rate: '19' }], { lines: '190.00', net: '190.00', vat: '36.13', gross: '226.13', due: '226.13' }))
		expect(short(result.differences)).toEqual(['vatAmount: 36.13 stated, 36.10 calculated, 0.03'])
	})

	it('recalculates the totals: allowances and charges of the document, the amount with VAT, what is paid already', () => {
		const lines: Line[] = [{ quantity: '2', price: '100.00', net: '200.00' }]
		const totals: Totals = { lines: '200.00', allowances: '10.00', net: '190.00', vat: '36.10', gross: '226.10', paid: '26.10', due: '200.00' }
		const breakdown = [{ taxable: '190.00', tax: '36.10', rate: '19' }]
		expect(check(ubl(lines, breakdown, totals, { documentAllowance: '10.00' }))).toEqual({ checked: 9, differences: [], scope: 'full' })
		const wrong = check(ubl(lines, breakdown, { ...totals, allowances: '12.00', gross: '226.20', due: '199.00' }, { documentAllowance: '10.00' }))
		expect(short(wrong.differences)).toEqual([
			'allowanceSum: 12.00 stated, 10.00 calculated, 2.00',
			'netTotal: 190.00 stated, 188.00 calculated, 2.00',
			'gross: 226.20 stated, 226.10 calculated, 0.10',
			'due: 199.00 stated, 200.10 calculated, -1.10',
		])
	})

	it('leaves out what it cannot calculate: a line without a price, an amount that is no number', () => {
		const result = check(ubl([{ quantity: '2', price: 'frei', net: '190.00' }], [{ taxable: '190.00', tax: '36.10', rate: '19' }], { lines: '190.00', net: '190.00', vat: 'viel', gross: '226.10', due: '226.10' }))
		expect(result.differences).toEqual([])
		// the sum of the lines, the net total, the taxable amount, the VAT of the rate and the amount due
		expect(result.checked).toBe(5)
	})
})

describe('how much of a document is recalculated', () => {
	const scope = (specification: string) => scopeOf(detect(parseXml(new TextEncoder().encode(ubl([], [], { lines: '0', net: '0', vat: '0', gross: '0', due: '0' }, { specification }))).document!))

	it('is everything for EN 16931 and what is built on it without extensions', () => {
		expect(scope('urn:cen.eu:en16931:2017')).toBe('full')
		expect(scope('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0')).toBe('full')
		expect(scope('urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0')).toBe('full')
		expect(scope('urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic')).toBe('full')
	})

	it('is only what stands on its own for extensions, other profiles and what the viewer does not know', () => {
		expect(scope('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0#conformant#urn:xeinkauf.de:kosit:extension:xrechnung_3.0')).toBe('partial')
		expect(scope('urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended')).toBe('partial')
		expect(scope('urn:factur-x.eu:1p0:minimum')).toBe('partial')
		expect(scope('urn:cen.eu:en16931:2026')).toBe('partial')
		expect(scopeOf(detect(parseXml(new TextEncoder().encode(ciiInvoice('urn:ferd:CrossIndustryDocument:invoice:1p0:comfort'))).document!))).toBe('partial')
	})

	it('then checks the lines, the VAT of each rate, the VAT total and the amount with VAT, and no other sum', () => {
		const extended = 'urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended'
		// the sum of the lines, the taxable amount and the amount due are off: they can have parts the viewer does not read
		const text = ubl([{ quantity: '2', price: '95.00', net: '190.01' }], [{ taxable: '205.00', tax: '38.95', rate: '19' }], { lines: '180.00', net: '205.00', vat: '38.95', gross: '243.95', due: '100.00' }, { specification: extended })
		const result = check(text)
		expect(result.scope).toBe('partial')
		expect(result.checked).toBe(4)
		expect(short(result.differences)).toEqual(['lineNet 1: 190.01 stated, 190.00 calculated, 0.01'])
	})
})

describe('the recalculation of an order', () => {
	const order = (text: string) => {
		const document = parseXml(new TextEncoder().encode(text)).document!
		const detection = detect(document)
		return recalculate(parseOrder(document, detection)!, scopeOfOrder(detection))
	}

	it('goes over the lines and the totals of an order as over those of an invoice', () => {
		const result = order(fullUblOrder)
		expect(result.scope).toBe('full')
		expect(result.checked).toBeGreaterThanOrEqual(5)
		expect(result.differences).toEqual([])
	})

	it('finds an order total that does not follow from its lines', () => {
		const wrong = order(fullUblOrder.replace('<cbc:LineExtensionAmount currencyID="EUR">270.00</cbc:LineExtensionAmount>', '<cbc:LineExtensionAmount currencyID="EUR">270.02</cbc:LineExtensionAmount>'))
		expect(short(wrong.differences).filter((entry) => entry.startsWith('lineSum'))).toEqual(['lineSum: 270.02 stated, 270.00 calculated, 0.02'])
	})

	it('recalculates of an order in another syntax only what stands on its own', () => {
		const document = parseXml(new TextEncoder().encode(fullUblOrder)).document!
		expect(scopeOfOrder({ ...detect(document), syntax: 'cio' })).toBe('partial')
	})
})
