// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads the rule files in /rules from disk, for the unit tests and the tools. The page gets them
// another way, as part of its own scripts (src/validation.ts).

import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { RuleSetId, SchemaFiles, Sources } from '../src/core/validation/index.ts'

const file = (path: string): string => readFileSync(fileURLToPath(new URL(`../rules/${path}`, import.meta.url)), 'utf8')

// The rules of a ZUGFeRD and Factur-X profile look their code lists up in a file beside them.
const facturX = (name: string): { main: string; includes: Record<string, string>; documents: Record<string, string> } => ({
	main: `factur-x/FACTUR-X_${name}.sch`,
	includes: {},
	documents: { [`FACTUR-X_${name}_codedb.xml`]: `factur-x/FACTUR-X_${name}_codedb.xml` },
})

// one file holds a rule set of Peppol, of Order-X and of ZUGFeRD 1.0
const single = (path: string): { main: string; includes: Record<string, string> } => ({ main: path, includes: {} })
const orderX = (name: string) => single(`order-x/SCRDMCCBDACIOMessageStructure_100pD20B_${name}.sch`)

const FILES: Record<RuleSetId, { main: string; includes: Record<string, string>; documents?: Record<string, string> }> = {
	'peppol-billing': single('peppol/PEPPOL-EN16931-UBL.sch'),
	'peppol-t01': single('peppol/PEPPOLBIS-T01.sch'),
	'peppol-t16': single('peppol/PEPPOLBIS-T16.sch'),
	'peppol-t19': single('peppol/PEPPOLBIS-T19.sch'),
	'peppol-t58': single('peppol/PEPPOLBIS-T58.sch'),
	'peppol-t71': single('peppol/PEPPOLBIS-T71.sch'),
	'peppol-t76': single('peppol/PEPPOLBIS-T76.sch'),
	'peppol-t77': single('peppol/PEPPOLBIS-T77.sch'),
	'peppol-t110': single('peppol/PEPPOLBIS-T110.sch'),
	'peppol-t111': single('peppol/PEPPOLBIS-T111.sch'),
	'peppol-t114': single('peppol/PEPPOLBIS-T114.sch'),
	'peppol-t115': single('peppol/PEPPOLBIS-T115.sch'),
	'peppol-t116': single('peppol/PEPPOLBIS-T116.sch'),
	'orderx-basic': orderX('BASIC'),
	'orderx-comfort': orderX('COMFORT'),
	'orderx-extended': orderX('EXTENDED'),
	'zugferd-1': single('zugferd-1/ZUGFeRD_1p0.sch'),
	'facturx-minimum': facturX('MINIMUM'),
	'facturx-basicwl': facturX('BASIC-WL'),
	'facturx-basic': facturX('BASIC'),
	'facturx-en16931': facturX('EN16931'),
	'facturx-extended': facturX('EXTENDED'),
	'en16931-ubl': { main: 'en16931/EN16931-UBL-validation-preprocessed.sch', includes: {} },
	'en16931-cii': { main: 'en16931/EN16931-CII-validation-preprocessed.sch', includes: {} },
	'xrechnung-ubl': {
		main: 'xrechnung/schematron/ubl/XRechnung-UBL-validation.sch',
		includes: { '../common.sch': 'xrechnung/schematron/common.sch' },
	},
	'xrechnung-cii': {
		main: 'xrechnung/schematron/cii/XRechnung-CII-validation.sch',
		includes: { '../common.sch': 'xrechnung/schematron/common.sch' },
	},
}

export const loadRulesFromDisk: Sources['rules'] = async (id) => ({
	main: file(FILES[id].main),
	includes: Object.fromEntries(Object.entries(FILES[id].includes).map(([href, path]) => [href, file(path)])),
	documents: Object.fromEntries(Object.entries(FILES[id].documents ?? {}).map(([href, path]) => [href, file(path)])),
})

function schemaFiles(folder: string, prefix = ''): SchemaFiles {
	const files: SchemaFiles = {}
	const directory = fileURLToPath(new URL(`../rules/schemas/${folder}/${prefix}`, import.meta.url))
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		if (entry.isDirectory()) Object.assign(files, schemaFiles(folder, `${prefix}${entry.name}/`))
		else if (entry.name.endsWith('.xsd')) files[`${prefix}${entry.name}`] = file(`schemas/${folder}/${prefix}${entry.name}`)
	}
	return files
}

export const loadSchemaFromDisk: Sources['schema'] = async (id) => schemaFiles(id)

export const loadLevelsFromDisk: Sources['levels'] = async () => file('kosit-validator-configuration/scenarios.xml')

/** Everything the check needs, read from /rules. */
export const sourcesFromDisk: Sources = { rules: loadRulesFromDisk, schema: loadSchemaFromDisk, levels: loadLevelsFromDisk }
