// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import type { Detection } from '../detect.ts'
import { validate, type Finding, type Unevaluated } from './evaluate.ts'
import { applyLevels, readConfiguration, scenarioOf, type LevelConfiguration } from './levels.ts'
import {
	applicableRuleSets,
	applicableSchema,
	hasConfiguredLevels,
	LEVEL_CONFIGURATION,
	RULE_SETS,
	SCHEMAS,
	type RuleSetId,
	type RuleSetInfo,
	type SchemaId,
} from './rule-sets.ts'
import type { SchemaFiles, SchemaFinding } from './schema.ts'
import { compileRules, type CompiledRules } from './schematron.ts'

export type { Finding, Unevaluated } from './evaluate.ts'
export type { Severity } from './schematron.ts'
export {
	applicableRuleSets,
	applicableSchema,
	hasConfiguredLevels,
	LEVEL_CONFIGURATION,
	RULE_SETS,
	SCHEMAS,
	type RuleSetId,
	type RuleSetInfo,
	type SchemaId,
} from './rule-sets.ts'
export type { SchemaFiles, SchemaFinding } from './schema.ts'

/** The text of a rule file and of the files it includes, by the address the include gives. */
export interface RuleSource {
	main: string
	includes: Record<string, string>
}

/**
 * Where the check gets its files from. The page and the tests each have their own way: the page
 * carries them inside its scripts, the tests and tools read them from disk.
 */
export interface Sources {
	/** The rule files of a rule set. */
	rules: (id: RuleSetId) => Promise<RuleSource>
	/** The files of an XML schema. */
	schema: (id: SchemaId) => Promise<SchemaFiles>
	/** The scenario file of the validator configuration, which sets the levels of rules. */
	levels: () => Promise<string>
}

export interface ValidationReport {
	/** The check against the XML schema, which comes before the rules. Null when no schema applies. */
	schema: { id: SchemaId; title: string; findings: SchemaFinding[] } | null
	/** The rule sets the document was checked against, with the number of rules in each. */
	ruleSets: (RuleSetInfo & { checks: number })[]
	findings: Finding[]
	unevaluated: Unevaluated[]
	/**
	 * Set when the findings carry the levels of the validator configuration instead of those of
	 * the rule files: the configuration, the scenario the document belongs to, and how many
	 * findings got another level. Null for a document the configuration sets no levels for.
	 */
	levels: { product: string; release: string; scenario: string; changed: number } | null
}

const compiled = new Map<RuleSetId, Promise<CompiledRules>>()

function rules(id: RuleSetId, load: Sources['rules']): Promise<CompiledRules> {
	let ready = compiled.get(id)
	if (!ready) {
		ready = load(id).then((source) => compileRules(id, source.main, source.includes))
		compiled.set(id, ready)
		// a failed download must not stick: the next check tries again
		ready.catch(() => compiled.delete(id))
	}
	return ready
}

let configuration: Promise<LevelConfiguration> | null = null

function levelConfiguration(load: Sources['levels']): Promise<LevelConfiguration> {
	if (!configuration) {
		const ready = load().then(readConfiguration)
		configuration = ready
		ready.catch(() => {
			if (configuration === ready) configuration = null
		})
	}
	return configuration
}

/**
 * Checks a document against every rule set that applies to it. The report is empty of rule sets
 * when none applies; that is not the same as a document without findings.
 */
export async function validateDocument(document: Document, detection: Detection, bytes: Uint8Array, sources: Sources): Promise<ValidationReport> {
	const report: ValidationReport = { schema: null, ruleSets: [], findings: [], unevaluated: [], levels: null }
	const schemaId = applicableSchema(detection)
	if (schemaId !== null) {
		// the library behind the schema check is large and loaded only here
		const { validateSchema } = await import('./schema.ts')
		report.schema = { ...SCHEMAS[schemaId], findings: validateSchema(schemaId, await sources.schema(schemaId), bytes) }
	}
	for (const id of applicableRuleSets(detection)) {
		const set = await rules(id, sources.rules)
		const result = await validate(set, document)
		report.ruleSets.push({ ...RULE_SETS[id], checks: set.checkCount })
		report.findings.push(...result.findings)
		report.unevaluated.push(...result.unevaluated)
	}
	if (hasConfiguredLevels(detection)) {
		const scenario = scenarioOf(await levelConfiguration(sources.levels), document)
		if (scenario && scenario.levels.size > 0) {
			report.levels = { ...LEVEL_CONFIGURATION, scenario: scenario.name, changed: applyLevels(report.findings, scenario) }
		}
	}
	return report
}
