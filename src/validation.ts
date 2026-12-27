// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The check of a document against the published rules, as the page uses it. This module and
// everything it imports (the XPath engine, the evaluator, the rule files) is loaded only when a
// visitor opens the check, so that reading an invoice does not wait for it.

import type { Detection } from './core/detect.ts'
import { validateDocument, type RuleSetId, type Sources, type ValidationReport } from './core/validation/index.ts'

// The rule files travel as text inside the site's own scripts: the page may open no connection,
// so it cannot fetch them.
const text = (module: Promise<{ default: string }>): Promise<string> => module.then((loaded) => loaded.default)

const common = (): Promise<string> => text(import('../rules/xrechnung/schematron/common.sch?raw'))

const SOURCES: Record<RuleSetId, () => Promise<{ main: string; includes: Record<string, string> }>> = {
	'en16931-ubl': async () => ({
		main: await text(import('../rules/en16931/EN16931-UBL-validation-preprocessed.sch?raw')),
		includes: {},
	}),
	'en16931-cii': async () => ({
		main: await text(import('../rules/en16931/EN16931-CII-validation-preprocessed.sch?raw')),
		includes: {},
	}),
	'xrechnung-ubl': async () => ({
		main: await text(import('../rules/xrechnung/schematron/ubl/XRechnung-UBL-validation.sch?raw')),
		includes: { '../common.sch': await common() },
	}),
	'xrechnung-cii': async () => ({
		main: await text(import('../rules/xrechnung/schematron/cii/XRechnung-CII-validation.sch?raw')),
		includes: { '../common.sch': await common() },
	}),
}

const sources: Sources = {
	rules: (id) => SOURCES[id](),
	schema: async (id) => (id === 'ubl-2.1' ? await import('./schemas/ubl.ts') : await import('./schemas/cii.ts')).default,
	levels: () => text(import('../rules/kosit-validator-configuration/scenarios.xml?raw')),
}

// One check per document: coming back to the tab shows the result that is already there.
const reports = new WeakMap<Document, Promise<ValidationReport>>()

export function checkDocument(document: Document, detection: Detection, bytes: Uint8Array): Promise<ValidationReport> {
	let report = reports.get(document)
	if (!report) {
		report = validateDocument(document, detection, bytes, sources)
		reports.set(document, report)
		report.catch(() => reports.delete(document))
	}
	return report
}
