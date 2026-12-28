// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The sample invoices behind the buttons under the drop area. A visitor judges the viewer by
// them, so each has to come out as what its button says: two without a finding, one with exactly
// the three faults that were put into it.

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { recalculate, scopeOf } from '../src/core/invoice/recalculate.ts'
import { loadFile } from '../src/core/load.ts'
import { validateDocument } from '../src/core/validation/index.ts'
import { loadSample, SAMPLE_IDS, type SampleId } from '../src/samples/index.ts'
import { sourcesFromDisk } from '../tools/node-rules.ts'

const getPdfJs = () => Promise.resolve(pdfjs)

async function open(id: SampleId, name: string) {
	const file = await loadFile(name, await loadSample(id), getPdfJs)
	const entry = file.entries[file.preferred]!
	const report = await validateDocument(entry.xml!.document!, entry.detection!, entry.bytes, sourcesFromDisk)
	return { file, entry, report }
}

const levels = (report: Awaited<ReturnType<typeof open>>['report']) =>
	[...new Set(report.findings.map((finding) => `${finding.id} ${finding.severity}`))].sort()

describe('the sample invoices', { timeout: 120_000 }, () => {
	it('are the three the buttons name', () => {
		expect(SAMPLE_IDS).toEqual(['xrechnung', 'zugferd', 'faulty'])
	})

	it('XRechnung: an XML file that is read in full and breaks nothing', async () => {
		const { file, entry, report } = await open('xrechnung', 'beispiel-xrechnung.xml')
		expect(file.kind).toBe('xml')
		expect(entry.detection).toMatchObject({ syntax: 'ubl', kind: 'invoice', profile: 'XRechnung 3.0' })
		expect(entry.invoice).toMatchObject({ number: 'R-2026-0815', seller: { name: 'Beispiel Lieferant GmbH' }, buyer: { name: 'Muster Kunde AG' } })
		expect(entry.invoice?.lines).toHaveLength(2)
		expect(report.schemas.map((schema) => [schema.id, schema.findings])).toEqual([['ubl-2.1', []]])
		expect(report.ruleSets.map((set) => set.title)).toEqual(['EN 16931', 'XRechnung 3.0'])
		expect(report.findings).toEqual([])
		expect(report.unevaluated).toEqual([])
		expect(report.levels?.scenario).toBe('EN16931 XRechnung (UBL Invoice)')
	})

	it('ZUGFeRD: a PDF with the invoice embedded under the name ZUGFeRD gives it, which breaks nothing', async () => {
		const { file, entry, report } = await open('zugferd', 'beispiel-zugferd.pdf')
		expect(file.kind).toBe('pdf')
		expect(file.entries.map((embedded) => embedded.name)).toEqual(['factur-x.xml'])
		expect(entry.detection).toMatchObject({ syntax: 'cii', kind: 'invoice', profile: 'EN 16931' })
		expect(entry.invoice).toMatchObject({ number: 'R-2026-0815', seller: { name: 'Beispiel Lieferant GmbH' } })
		expect(entry.invoice?.lines).toHaveLength(2)
		// an invoice in CII that claims the plain standard is of the ZUGFeRD profile EN 16931 as well
		expect(report.schemas.map((schema) => [schema.id, schema.findings])).toEqual([
			['cii-d16b', []],
			['facturx-en16931', []],
		])
		expect(report.ruleSets.map((set) => set.title)).toEqual(['EN 16931', 'ZUGFeRD / Factur-X EN 16931'])
		expect(report.findings).toEqual([])
		expect(report.unevaluated).toEqual([])
	})

	it('are recalculated to the cent: two without a difference, the third with its wrong amount due', async () => {
		const differences = async (id: SampleId) => {
			const { entry } = await open(id, 'sample')
			const result = recalculate(entry.invoice!, scopeOf(entry.detection!))
			return { scope: result.scope, checked: result.checked, differences: result.differences.map((found) => `${found.kind} ${found.stated} ${found.calculated}`) }
		}
		expect(await differences('xrechnung')).toEqual({ scope: 'full', checked: 10, differences: [] })
		expect(await differences('zugferd')).toEqual({ scope: 'full', checked: 10, differences: [] })
		expect(await differences('faulty')).toEqual({ scope: 'full', checked: 10, differences: ['due 262.10 226.10'] })
	})

	it('the one with faults: exactly the three that were put into it', async () => {
		const { entry, report } = await open('faulty', 'beispiel-mit-fehlern.xml')
		expect(entry.detection).toMatchObject({ syntax: 'ubl', kind: 'invoice', profile: 'XRechnung 3.0' })
		expect(report.schemas.map((schema) => [schema.id, schema.findings])).toEqual([['ubl-2.1', []]])
		expect(report.unevaluated).toEqual([])
		expect(levels(report)).toEqual(['BR-CL-23 warning', 'BR-CO-16 fatal', 'BR-DE-15 fatal'])
		// the unit code is an error to the rule file and a warning in an XRechnung
		expect(report.findings.find((finding) => finding.id === 'BR-CL-23')?.publishedSeverity).toBe('fatal')
	})
})
