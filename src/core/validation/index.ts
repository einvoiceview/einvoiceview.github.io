// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import type { Detection } from '../detect.ts'
import { Cancelled, validate, type Cancellation, type Finding, type Unevaluated } from './evaluate.ts'
import { applyLevels, readConfiguration, scenarioOf, type LevelConfiguration } from './levels.ts'
import {
	applicableRuleSets,
	applicableSchemas,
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

export { Cancelled, type Cancellation, type Finding, type Unevaluated } from './evaluate.ts'
export type { Severity } from './schematron.ts'
export {
	applicableRuleSets,
	applicableSchemas,
	facturXProfile,
	hasConfiguredLevels,
	LEVEL_CONFIGURATION,
	orderXProfile,
	RULE_SETS,
	SCHEMAS,
	type FacturXId,
	type OrderXId,
	type PeppolId,
	type RuleSetId,
	type RuleSetInfo,
	type SchemaId,
} from './rule-sets.ts'
export type { SchemaFiles, SchemaFinding } from './schema.ts'

/**
 * The text of a rule file, of the files it includes and of the files its rules look values up
 * in, each by the address the rule file gives.
 */
export interface RuleSource {
	main: string
	includes: Record<string, string>
	documents?: Record<string, string>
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
	/** The checks against XML schemas, which come before the rules. Empty when no schema applies. */
	schemas: { id: SchemaId; title: string; findings: SchemaFinding[] }[]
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
		ready = load(id).then((source) => compileRules(id, source.main, source.includes, source.documents))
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
export async function validateDocument(
	document: Document,
	detection: Detection,
	bytes: Uint8Array,
	sources: Sources,
	cancellation?: Cancellation,
): Promise<ValidationReport> {
	// between the steps, each of which may have waited for a download
	const proceed = (): void => {
		if (cancellation?.cancelled) throw new Cancelled()
	}
	const report: ValidationReport = { schemas: [], ruleSets: [], findings: [], unevaluated: [], levels: null }
	const schemaIds = applicableSchemas(detection)
	if (schemaIds.length > 0) {
		// the library behind the schema check is large and loaded only here
		const { validateSchema } = await import('./schema.ts')
		// What a second schema says in the same words about the same line is listed once, under the first.
		const said = new Set<string>()
		const schemaKey = (finding: SchemaFinding): string => `${finding.line} ${finding.message}`
		for (const schemaId of schemaIds) {
			const files = await sources.schema(schemaId)
			proceed()
			const found = validateSchema(schemaId, files, bytes)
			report.schemas.push({ ...SCHEMAS[schemaId], findings: found.filter((finding) => !said.has(schemaKey(finding))) })
			for (const finding of found) said.add(schemaKey(finding))
		}
	}
	// A profile of ZUGFeRD repeats rules of EN 16931 under the same numbers. Where a second rule
	// set reports the same rule at the same place with the same level, it is one finding. The same
	// goes for a rule that neither could evaluate.
	// a rule without a number is known by its wording
	const findingKey = (finding: Finding): string => [finding.id || finding.message, finding.location, finding.severity].join('\n')
	const skippedKey = (entry: Unevaluated): string => [entry.id, entry.location].join('\n')
	for (const id of applicableRuleSets(detection)) {
		const set = await rules(id, sources.rules)
		proceed()
		const result = await validate(set, document, cancellation)
		report.ruleSets.push({ ...RULE_SETS[id], checks: set.checkCount })
		// compared with what the sets before this one found: a rule may name one place twice on its own
		const reported = new Set(report.findings.map(findingKey))
		const skipped = new Set(report.unevaluated.map(skippedKey))
		report.findings.push(...result.findings.filter((finding) => !reported.has(findingKey(finding))))
		report.unevaluated.push(...result.unevaluated.filter((entry) => !skipped.has(skippedKey(entry))))
	}
	if (hasConfiguredLevels(detection)) {
		const scenario = scenarioOf(await levelConfiguration(sources.levels), document)
		if (scenario && scenario.levels.size > 0) {
			report.levels = { ...LEVEL_CONFIGURATION, scenario: scenario.name, changed: applyLevels(report.findings, scenario) }
		}
	}
	return report
}
