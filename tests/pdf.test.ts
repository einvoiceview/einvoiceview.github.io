// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { LoadError, loadFile } from '../src/core/load.ts'
import { PdfReadError, readPdfAttachments } from '../src/core/pdf.ts'
import { buildPdf } from './helpers/pdf.ts'
import { ciiInvoice, ublOrder } from './helpers/samples.ts'

const getPdfJs = () => Promise.resolve(pdfjs)
const decoder = new TextDecoder()

describe('readPdfAttachments', () => {
	it('returns every embedded file with its name, description and content', async () => {
		const pdf = buildPdf([
			{ name: 'factur-x.xml', content: '<a/>', description: 'Invoice data' },
			{ name: 'terms.txt', content: 'Payable within 14 days.' },
		])
		const attachments = await readPdfAttachments(pdfjs, pdf)
		expect(attachments.map((attachment) => attachment.name)).toEqual(['factur-x.xml', 'terms.txt'])
		expect(attachments[0]?.description).toBe('Invoice data')
		expect(decoder.decode(attachments[0]?.bytes)).toBe('<a/>')
		expect(decoder.decode(attachments[1]?.bytes)).toBe('Payable within 14 days.')
	})

	it('finds files that sit in a nested node of the name tree', async () => {
		const pdf = buildPdf([{ name: 'order.xml', content: ublOrder() }], { nestedNameTree: true })
		const attachments = await readPdfAttachments(pdfjs, pdf)
		expect(attachments).toHaveLength(1)
		expect(decoder.decode(attachments[0]?.bytes)).toBe(ublOrder())
	})

	it('returns an empty list for a PDF without embedded files', async () => {
		expect(await readPdfAttachments(pdfjs, buildPdf([]))).toEqual([])
	})

	it('rejects a file that only starts like a PDF', async () => {
		const broken = new TextEncoder().encode('%PDF-1.7\nthis is not a PDF')
		await expect(readPdfAttachments(pdfjs, broken)).rejects.toBeInstanceOf(PdfReadError)
	})
})

describe('loadFile', () => {
	it('shows the order in a PDF first, whatever its file is called', async () => {
		const pdf = buildPdf(
			[
				{ name: 'A-2026-0042_ubl_bis3.xml', content: ublOrder() },
				{ name: 'A-2026-0042.txt', content: 'plain text' },
			],
			{ nestedNameTree: true },
		)
		const file = await loadFile('quotation.pdf', pdf, getPdfJs)
		expect(file.kind).toBe('pdf')
		expect(file.entries.map((entry) => entry.name)).toEqual(['A-2026-0042.txt', 'A-2026-0042_ubl_bis3.xml'])
		expect(file.preferred).toBe(1)
		expect(file.entries[0]).toMatchObject({ xml: null, detection: null })
		expect(file.entries[1]?.detection).toMatchObject({ kind: 'order', profile: 'Peppol BIS 3 (order)' })
	})

	it('reads an XML file directly and never asks for pdf.js', async () => {
		const xml = new TextEncoder().encode(ciiInvoice('urn:cen.eu:en16931:2017'))
		const file = await loadFile('invoice.xml', xml, () => Promise.reject(new Error('pdf.js must not be loaded')))
		expect(file.kind).toBe('xml')
		expect(file.entries).toHaveLength(1)
		expect(file.entries[0]?.detection).toMatchObject({ syntax: 'cii', kind: 'invoice', profile: 'EN 16931' })
	})

	it('keeps a malformed XML file as an entry with its error', async () => {
		const file = await loadFile('broken.xml', new TextEncoder().encode('<a><b></a>'), getPdfJs)
		expect(file.entries[0]?.detection).toBeNull()
		expect(file.entries[0]?.xml?.error).toBeTruthy()
	})

	it('rejects a file that is neither PDF nor XML', async () => {
		const error = await loadFile('notes.txt', new TextEncoder().encode('hello'), getPdfJs).catch((reason: unknown) => reason)
		expect(error).toBeInstanceOf(LoadError)
		expect((error as LoadError).reason).toBe('unsupported')
	})

	it('reports a broken PDF as such', async () => {
		const broken = new TextEncoder().encode('%PDF-1.7\nthis is not a PDF')
		const error = await loadFile('broken.pdf', broken, getPdfJs).catch((reason: unknown) => reason)
		expect((error as LoadError).reason).toBe('pdf-invalid')
	})
})
