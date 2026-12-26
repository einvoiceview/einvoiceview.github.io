// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { describe, expect, it } from 'vitest'
import { contentKind, decodeText } from '../src/core/bytes.ts'
import { formatXml } from '../src/core/format.ts'
import { buildOutline, humanize } from '../src/core/outline.ts'
import { parseXml } from '../src/core/xml.ts'
import { ublOrder } from './helpers/samples.ts'

const utf8 = new TextEncoder()

function utf16le(text: string, byteOrderMark: boolean): Uint8Array {
	const bytes = new Uint8Array((text.length + (byteOrderMark ? 1 : 0)) * 2)
	const view = new DataView(bytes.buffer)
	let offset = 0
	if (byteOrderMark) {
		view.setUint16(0, 0xfeff, true)
		offset = 2
	}
	for (let index = 0; index < text.length; index++) {
		view.setUint16(offset + index * 2, text.charCodeAt(index), true)
	}
	return bytes
}

function latin1(text: string): Uint8Array {
	return Uint8Array.from(text, (character) => character.charCodeAt(0))
}

function parseText(text: string): Document {
	const parsed = parseXml(utf8.encode(text))
	if (!parsed.document) throw new Error(`not well-formed: ${parsed.error}`)
	return parsed.document
}

describe('contentKind', () => {
	it('recognizes a PDF by its marker, also when bytes precede it', () => {
		expect(contentKind(utf8.encode('%PDF-1.7\n'))).toBe('pdf')
		expect(contentKind(utf8.encode('\n\n junk %PDF-1.4\n'))).toBe('pdf')
	})

	it('recognizes XML with and without a declaration or byte order mark', () => {
		expect(contentKind(utf8.encode('<?xml version="1.0"?><a/>'))).toBe('xml')
		expect(contentKind(utf8.encode('﻿  <a/>'))).toBe('xml')
		expect(contentKind(utf16le('<?xml version="1.0" encoding="UTF-16"?><a/>', true))).toBe('xml')
		expect(contentKind(utf16le('<a/>', false))).toBe('xml')
	})

	it('reports anything else as other', () => {
		expect(contentKind(utf8.encode('Rechnung Nr. 1'))).toBe('other')
		expect(contentKind(new Uint8Array(0))).toBe('other')
		expect(contentKind(Uint8Array.of(0x50, 0x4b, 0x03, 0x04))).toBe('other')
	})
})

describe('decodeText', () => {
	it('follows the byte order mark', () => {
		const decoded = decodeText(utf16le('<a>Größe</a>', true))
		expect(decoded.encoding).toBe('utf-16le')
		expect(decoded.text).toBe('<a>Größe</a>')
	})

	it('follows the encoding in the XML declaration', () => {
		const decoded = decodeText(latin1('<?xml version="1.0" encoding="ISO-8859-1"?><a>Größe</a>'))
		expect(decoded.encoding).toBe('iso-8859-1')
		expect(decoded.text).toContain('<a>Größe</a>')
	})

	it('falls back to UTF-8 for an encoding it does not know', () => {
		const decoded = decodeText(utf8.encode('<?xml version="1.0" encoding="x-nonsense"?><a>Größe</a>'))
		expect(decoded.encoding).toBe('utf-8')
		expect(decoded.text).toContain('Größe')
	})
})

describe('parseXml', () => {
	it('parses a well-formed file', () => {
		const parsed = parseXml(utf8.encode(ublOrder()))
		expect(parsed.error).toBeNull()
		expect(parsed.document?.documentElement.localName).toBe('Order')
	})

	it('reports a malformed file instead of a document', () => {
		const parsed = parseXml(utf8.encode('<a><b></a>'))
		expect(parsed.document).toBeNull()
		expect(parsed.error).toBeTruthy()
		expect(parsed.text).toBe('<a><b></a>')
	})
})

describe('humanize', () => {
	it.each([
		['BuyerCustomerParty', 'Buyer Customer Party'],
		['CustomizationID', 'Customization ID'],
		['UBLVersionID', 'UBL Version ID'],
		['ID', 'ID'],
		['CrossIndustryInvoice', 'Cross Industry Invoice'],
	])('%s', (name, expected) => {
		expect(humanize(name)).toBe(expected)
	})
})

describe('buildOutline', () => {
	it('keeps values and attributes and leaves out namespace declarations', () => {
		const outline = buildOutline(parseText(ublOrder()))
		expect(outline.name).toBe('Order')
		expect(outline.attributes).toEqual([])
		const id = outline.children.find((node) => node.name === 'cbc:ID')
		expect(id).toMatchObject({ label: 'ID', value: 'A-2026-0042', children: [] })
		const line = outline.children.find((node) => node.name === 'cac:OrderLine')
		const quantity = line?.children[0]?.children.find((node) => node.name === 'cbc:Quantity')
		expect(quantity).toMatchObject({ label: 'Quantity', value: '3', attributes: [{ name: 'unitCode', value: 'C62' }] })
	})
})

describe('formatXml', () => {
	function render(text: string): string[] {
		return formatXml(parseText(text)).map(
			(line) => '  '.repeat(line.indent) + line.tokens.map((token) => (token.kind === 'omitted' ? '[cut]' : token.text)).join(''),
		)
	}

	it('puts one element on each line, indented by depth', () => {
		expect(render('<a x="1"><b>text</b><c/><d><e>1</e></d></a>')).toEqual([
			'<a x="1">',
			'  <b>text</b>',
			'  <c/>',
			'  <d>',
			'    <e>1</e>',
			'  </d>',
			'</a>',
		])
	})

	it('escapes markup characters in text and attribute values', () => {
		expect(render('<a x="&quot;&lt;">1 &lt; 2 &amp; 3</a>')).toEqual(['<a x="&quot;&lt;">1 &lt; 2 &amp; 3</a>'])
	})

	it('keeps comments and cuts very long text', () => {
		const lines = render(`<a><!-- note --><b>${'A'.repeat(1000)}</b></a>`)
		expect(lines[1]).toBe('  <!-- note -->')
		expect(lines[2]).toBe(`  <b>${'A'.repeat(120)}[cut]</b>`)
	})
})
