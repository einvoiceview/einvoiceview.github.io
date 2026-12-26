// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { describe, expect, it } from 'vitest'
import { describeSpecification, detect } from '../src/core/detect.ts'
import { parseXml } from '../src/core/xml.ts'
import {
	ciiInvoice,
	crossIndustryOrder,
	ublCreditNote,
	ublDocument,
	ublInvoice,
	ublOrder,
	zugferd1Invoice,
} from './helpers/samples.ts'

function detectText(text: string) {
	const parsed = parseXml(new TextEncoder().encode(text))
	if (!parsed.document) throw new Error(`sample is not well-formed: ${parsed.error}`)
	return detect(parsed.document)
}

describe('describeSpecification', () => {
	it.each([
		['urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0', 'XRechnung 3.0'],
		['urn:cen.eu:en16931:2017#compliant#urn:xoev-de:kosit:standard:xrechnung_2.3', 'XRechnung 2.3'],
		[
			'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0#conformant#urn:xeinkauf.de:kosit:extension:xrechnung_3.0',
			'XRechnung 3.0 Extension',
		],
		['urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0', 'Peppol BIS Billing 3.0'],
		['urn:factur-x.eu:1p0:minimum', 'ZUGFeRD 2 / Factur-X MINIMUM'],
		['urn:factur-x.eu:1p0:basicwl', 'ZUGFeRD 2 / Factur-X BASIC WL'],
		['urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic', 'ZUGFeRD 2 / Factur-X BASIC'],
		['urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended', 'ZUGFeRD 2 / Factur-X EXTENDED'],
		['urn:cen.eu:en16931:2017#conformant#urn:zugferd.de:2p0:extended', 'ZUGFeRD 2.0 EXTENDED'],
		['urn:ferd:CrossIndustryDocument:invoice:1p0:comfort', 'ZUGFeRD 1.0 COMFORT'],
		['urn:order-x.eu:1p0:basic', 'Order-X BASIC'],
		['urn:fdc:peppol.eu:poacc:trns:order:3', 'Peppol BIS 3 (order)'],
		['urn:fdc:peppol.eu:poacc:trns:order_response:3', 'Peppol BIS 3 (order response)'],
		['urn:cen.eu:en16931:2017', 'EN 16931'],
		['urn:cen.eu:en16931:2026', 'EN 16931 (2026)'],
		[
			'urn:cen.eu:en16931:2026#compliant#urn:xeinkauf.de:kosit:xrechnung_4.0#compliant#urn:xeinkauf.de:kosit:xrechnung:cvd_0.9',
			'XRechnung 4.0',
		],
		['urn:cen.eu:en16931:2017#compliant#urn:example:some-national-rules:1.0', 'EN 16931 (CIUS)'],
		['urn:cen.eu:en16931:2026#conformant#urn:example:some-extension:1.0', 'EN 16931 (Extension)'],
	])('%s', (specification, expected) => {
		expect(describeSpecification(specification)).toBe(expected)
	})

	it('returns null for an identifier it does not know', () => {
		expect(describeSpecification('urn:example:something-else')).toBeNull()
	})
})

describe('detect', () => {
	it('recognizes a Cross Industry Invoice and reads its identifiers', () => {
		const detection = detectText(ciiInvoice('urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended'))
		expect(detection).toMatchObject({
			syntax: 'cii',
			kind: 'invoice',
			rootName: 'CrossIndustryInvoice',
			specification: 'urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended',
			process: 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0',
			typeCode: '380',
			profile: 'ZUGFeRD 2 / Factur-X EXTENDED',
		})
	})

	it('takes a Cross Industry Invoice with type code 381 for a credit note', () => {
		expect(detectText(ciiInvoice('urn:cen.eu:en16931:2017', '381')).kind).toBe('creditNote')
	})

	it('recognizes ZUGFeRD 1.0', () => {
		expect(detectText(zugferd1Invoice())).toMatchObject({
			syntax: 'zugferd1',
			kind: 'invoice',
			profile: 'ZUGFeRD 1.0 COMFORT',
		})
	})

	it('recognizes Order-X and tells order from order response', () => {
		expect(detectText(crossIndustryOrder())).toMatchObject({ syntax: 'cio', kind: 'order', profile: 'Order-X BASIC' })
		expect(detectText(crossIndustryOrder('urn:order-x.eu:1p0:comfort', '231')).kind).toBe('orderResponse')
	})

	it('recognizes a UBL invoice as XRechnung', () => {
		expect(
			detectText(ublInvoice('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0')),
		).toMatchObject({ syntax: 'ubl', kind: 'invoice', typeCode: '380', profile: 'XRechnung 3.0' })
	})

	it('recognizes a UBL credit note', () => {
		expect(
			detectText(ublCreditNote('urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0')),
		).toMatchObject({ syntax: 'ubl', kind: 'creditNote', typeCode: '381', profile: 'Peppol BIS Billing 3.0' })
	})

	it('recognizes the UBL order that other viewers show nothing for', () => {
		expect(detectText(ublOrder())).toMatchObject({
			syntax: 'ubl',
			kind: 'order',
			rootName: 'Order',
			rootNamespace: 'urn:oasis:names:specification:ubl:schema:xsd:Order-2',
			specification: 'urn:fdc:peppol.eu:poacc:trns:order:3',
			process: 'urn:fdc:peppol.eu:poacc:bis:ordering:3',
			profile: 'Peppol BIS 3 (order)',
		})
	})

	it.each([
		['OrderResponse', 'orderResponse'],
		['DespatchAdvice', 'despatchAdvice'],
		['Catalogue', 'catalogue'],
		['Quotation', 'otherUbl'],
	])('recognizes the UBL document type %s', (type, kind) => {
		expect(detectText(ublDocument(type))).toMatchObject({ syntax: 'ubl', kind, rootName: type })
	})

	it('does not take a root element in a foreign namespace for UBL', () => {
		const detection = detectText('<Invoice xmlns="urn:example:not-ubl"><ID>1</ID></Invoice>')
		expect(detection).toMatchObject({ syntax: 'unknown', kind: 'unknown', rootName: 'Invoice' })
	})

	it('reports any other XML as unknown, with its root element', () => {
		expect(detectText('<note><to>Someone</to></note>')).toMatchObject({
			syntax: 'unknown',
			kind: 'unknown',
			rootName: 'note',
			rootNamespace: '',
			specification: null,
			profile: null,
		})
	})
})
