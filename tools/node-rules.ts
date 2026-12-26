// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads the rule files in /rules from disk, for the unit tests and the reference tool. The page
// gets them another way, as part of its own scripts (src/validation.ts).

import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { RuleLoader, RuleSetId, SchemaFiles, SchemaLoader } from '../src/core/validation/index.ts'

const file = (path: string): string => readFileSync(fileURLToPath(new URL(`../rules/${path}`, import.meta.url)), 'utf8')

const FILES: Record<RuleSetId, { main: string; includes: Record<string, string> }> = {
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

export const loadRulesFromDisk: RuleLoader = async (id) => ({
	main: file(FILES[id].main),
	includes: Object.fromEntries(Object.entries(FILES[id].includes).map(([href, path]) => [href, file(path)])),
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

export const loadSchemaFromDisk: SchemaLoader = async (id) => schemaFiles(id)
