// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The sample invoices behind the buttons under the drop area, for a visitor who has no file at
// hand. One invented invoice in three forms:
//
// - an XRechnung in UBL that breaks no rule,
// - the same invoice as ZUGFeRD in the profile EN 16931, inside a PDF as ZUGFeRD carries it,
// - the XRechnung with three faults: the amount due does not follow from the totals, the buyer
//   reference is missing, and a unit code is one that no code list has.
//
// Like the rule files they travel as text inside the site's own scripts, because the page may
// open no connection. This module is loaded when a button is pressed.

import { pdfWithEmbeddedXml } from './pdf.ts'

export type SampleId = 'xrechnung' | 'zugferd' | 'faulty'

export const SAMPLE_IDS: SampleId[] = ['xrechnung', 'zugferd', 'faulty']

const text = (module: Promise<{ default: string }>): Promise<string> => module.then((loaded) => loaded.default)

/** The bytes of a sample, as a file of that kind would have them. */
export async function loadSample(id: SampleId): Promise<Uint8Array> {
	const encoder = new TextEncoder()
	if (id === 'xrechnung') return encoder.encode(await text(import('./xrechnung.xml?raw')))
	if (id === 'faulty') return encoder.encode(await text(import('./faulty.xml?raw')))
	const xml = encoder.encode(await text(import('./zugferd.xml?raw')))
	// "factur-x.xml" is the name ZUGFeRD 2 and Factur-X give the embedded invoice
	return pdfWithEmbeddedXml('factur-x.xml', xml, 'Factur-X/ZUGFeRD invoice')
}
