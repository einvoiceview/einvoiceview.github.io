// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The check of a document against the published rules, as the page uses it. This module and
// everything it imports (the XPath engine, the evaluator, the rule files) is loaded only when a
// visitor opens the check, so that reading an invoice does not wait for it.

import type { Detection } from './core/detect.ts'
import {
	validateDocument,
	type Cancellation,
	type RuleSetId,
	type RuleSource,
	type SchemaFiles,
	type SchemaId,
	type Sources,
	type ValidationReport,
} from './core/validation/index.ts'

// The rule files travel as text inside the site's own scripts: the page may open no connection,
// so it cannot fetch them.
const text = (module: Promise<{ default: string }>): Promise<string> => module.then((loaded) => loaded.default)

const common = (): Promise<string> => text(import('../rules/xrechnung/schematron/common.sch?raw'))

// The rules of a ZUGFeRD and Factur-X profile look their code lists up in a file beside them.
const facturX = async (name: string, rules: Promise<{ default: string }>, codes: Promise<{ default: string }>): Promise<RuleSource> => ({
	main: await text(rules),
	includes: {},
	documents: { [`FACTUR-X_${name}_codedb.xml`]: await text(codes) },
})

// one file holds a rule set of Peppol, of Order-X and of ZUGFeRD 1.0
const single = async (rules: Promise<{ default: string }>): Promise<RuleSource> => ({ main: await text(rules), includes: {} })

const SOURCES: Record<RuleSetId, () => Promise<RuleSource>> = {
	'peppol-billing': () => single(import('../rules/peppol/PEPPOL-EN16931-UBL.sch?raw')),
	'peppol-t01': () => single(import('../rules/peppol/PEPPOLBIS-T01.sch?raw')),
	'peppol-t16': () => single(import('../rules/peppol/PEPPOLBIS-T16.sch?raw')),
	'peppol-t19': () => single(import('../rules/peppol/PEPPOLBIS-T19.sch?raw')),
	'peppol-t58': () => single(import('../rules/peppol/PEPPOLBIS-T58.sch?raw')),
	'peppol-t71': () => single(import('../rules/peppol/PEPPOLBIS-T71.sch?raw')),
	'peppol-t76': () => single(import('../rules/peppol/PEPPOLBIS-T76.sch?raw')),
	'peppol-t77': () => single(import('../rules/peppol/PEPPOLBIS-T77.sch?raw')),
	'peppol-t110': () => single(import('../rules/peppol/PEPPOLBIS-T110.sch?raw')),
	'peppol-t111': () => single(import('../rules/peppol/PEPPOLBIS-T111.sch?raw')),
	'peppol-t114': () => single(import('../rules/peppol/PEPPOLBIS-T114.sch?raw')),
	'peppol-t115': () => single(import('../rules/peppol/PEPPOLBIS-T115.sch?raw')),
	'peppol-t116': () => single(import('../rules/peppol/PEPPOLBIS-T116.sch?raw')),
	'orderx-basic': () => single(import('../rules/order-x/SCRDMCCBDACIOMessageStructure_100pD20B_BASIC.sch?raw')),
	'orderx-comfort': () => single(import('../rules/order-x/SCRDMCCBDACIOMessageStructure_100pD20B_COMFORT.sch?raw')),
	'orderx-extended': () => single(import('../rules/order-x/SCRDMCCBDACIOMessageStructure_100pD20B_EXTENDED.sch?raw')),
	'zugferd-1': () => single(import('../rules/zugferd-1/ZUGFeRD_1p0.sch?raw')),
	'facturx-minimum': () =>
		facturX('MINIMUM', import('../rules/factur-x/FACTUR-X_MINIMUM.sch?raw'), import('../rules/factur-x/FACTUR-X_MINIMUM_codedb.xml?raw')),
	'facturx-basicwl': () =>
		facturX('BASIC-WL', import('../rules/factur-x/FACTUR-X_BASIC-WL.sch?raw'), import('../rules/factur-x/FACTUR-X_BASIC-WL_codedb.xml?raw')),
	'facturx-basic': () =>
		facturX('BASIC', import('../rules/factur-x/FACTUR-X_BASIC.sch?raw'), import('../rules/factur-x/FACTUR-X_BASIC_codedb.xml?raw')),
	'facturx-en16931': () =>
		facturX('EN16931', import('../rules/factur-x/FACTUR-X_EN16931.sch?raw'), import('../rules/factur-x/FACTUR-X_EN16931_codedb.xml?raw')),
	'facturx-extended': () =>
		facturX('EXTENDED', import('../rules/factur-x/FACTUR-X_EXTENDED.sch?raw'), import('../rules/factur-x/FACTUR-X_EXTENDED_codedb.xml?raw')),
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

const SCHEMA_FILES: Record<SchemaId, () => Promise<SchemaFiles>> = {
	'ubl-2.1': async () => (await import('./schemas/ubl.ts')).default,
	'ubl-2.3': async () => (await import('./schemas/ubl-2.3.ts')).default,
	'cii-d16b': async () => (await import('./schemas/cii.ts')).default,
	// the five profile schemas are a few kilobytes each and travel together
	'facturx-minimum': async () => (await import('./schemas/factur-x.ts')).default['facturx-minimum'],
	'facturx-basicwl': async () => (await import('./schemas/factur-x.ts')).default['facturx-basicwl'],
	'facturx-basic': async () => (await import('./schemas/factur-x.ts')).default['facturx-basic'],
	'facturx-en16931': async () => (await import('./schemas/factur-x.ts')).default['facturx-en16931'],
	'facturx-extended': async () => (await import('./schemas/factur-x.ts')).default['facturx-extended'],
	'orderx-basic': async () => (await import('./schemas/order-x.ts')).default['orderx-basic'],
	'orderx-comfort': async () => (await import('./schemas/order-x.ts')).default['orderx-comfort'],
	'orderx-extended': async () => (await import('./schemas/order-x.ts')).default['orderx-extended'],
	'zugferd-1': async () => (await import('./schemas/zugferd-1.ts')).default,
}

const sources: Sources = {
	rules: (id) => SOURCES[id](),
	schema: (id) => SCHEMA_FILES[id](),
	levels: () => text(import('../rules/kosit-validator-configuration/scenarios.xml?raw')),
}

// One check per document: coming back to a document shows the result that is already there. A
// check that was called off or failed is forgotten, so that the next one starts anew.
const reports = new WeakMap<Document, Promise<ValidationReport>>()

export function checkDocument(document: Document, detection: Detection, bytes: Uint8Array, cancellation?: Cancellation): Promise<ValidationReport> {
	let report = reports.get(document)
	if (!report) {
		report = validateDocument(document, detection, bytes, sources, cancellation)
		reports.set(document, report)
		report.catch(() => reports.delete(document))
	}
	return report
}
