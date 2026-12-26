// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import type { Detection } from '../detect.ts'
import { validate, type Finding, type Unevaluated } from './evaluate.ts'
import { applicableRuleSets, RULE_SETS, type RuleSetId, type RuleSetInfo } from './rule-sets.ts'
import { compileRules, type CompiledRules } from './schematron.ts'

export type { Finding, Unevaluated } from './evaluate.ts'
export type { Severity } from './schematron.ts'
export { applicableRuleSets, RULE_SETS, type RuleSetId, type RuleSetInfo } from './rule-sets.ts'

/** The text of a rule file and of the files it includes, by the address the include gives. */
export interface RuleSource {
	main: string
	includes: Record<string, string>
}

/** Fetches the rule files of a rule set. The page and the tests each have their own way. */
export type RuleLoader = (id: RuleSetId) => Promise<RuleSource>

export interface ValidationReport {
	/** The rule sets the document was checked against, with the number of rules in each. */
	ruleSets: (RuleSetInfo & { checks: number })[]
	findings: Finding[]
	unevaluated: Unevaluated[]
}

const compiled = new Map<RuleSetId, Promise<CompiledRules>>()

function rules(id: RuleSetId, load: RuleLoader): Promise<CompiledRules> {
	let ready = compiled.get(id)
	if (!ready) {
		ready = load(id).then((source) => compileRules(id, source.main, source.includes))
		compiled.set(id, ready)
		// a failed download must not stick: the next check tries again
		ready.catch(() => compiled.delete(id))
	}
	return ready
}

/**
 * Checks a document against every rule set that applies to it. The report is empty of rule sets
 * when none applies; that is not the same as a document without findings.
 */
export async function validateDocument(document: Document, detection: Detection, load: RuleLoader): Promise<ValidationReport> {
	const report: ValidationReport = { ruleSets: [], findings: [], unevaluated: [] }
	for (const id of applicableRuleSets(detection)) {
		const set = await rules(id, load)
		const result = await validate(set, document)
		report.ruleSets.push({ ...RULE_SETS[id], checks: set.checkCount })
		report.findings.push(...result.findings)
		report.unevaluated.push(...result.unevaluated)
	}
	return report
}
