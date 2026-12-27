// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Which published rule sets the viewer has, and which of them apply to a document. This module
// is small on purpose: the page needs it to decide whether to offer a check at all, before the
// engine and the rules themselves are loaded.

import type { Detection } from '../detect.ts'

export type RuleSetId = 'en16931-ubl' | 'en16931-cii' | 'xrechnung-ubl' | 'xrechnung-cii'

/** The XML schemas the viewer has: UBL 2.1 for invoice and credit note, and the Cross Industry Invoice D16B. */
export type SchemaId = 'ubl-2.1' | 'cii-d16b'

export const SCHEMAS: Record<SchemaId, { id: SchemaId; title: string }> = {
	'ubl-2.1': { id: 'ubl-2.1', title: 'UBL 2.1' },
	'cii-d16b': { id: 'cii-d16b', title: 'UN/CEFACT CII D16B' },
}

export interface RuleSetInfo {
	id: RuleSetId
	/** The specification the rules belong to. */
	title: string
	/** The version of the rule files, as their publisher numbers it. */
	version: string
}

// The rule files are in /rules, with their origin and licenses in /rules/README.md.
export const RULE_SETS: Record<RuleSetId, RuleSetInfo> = {
	'en16931-ubl': { id: 'en16931-ubl', title: 'EN 16931', version: '1.3.17.1' },
	'en16931-cii': { id: 'en16931-cii', title: 'EN 16931', version: '1.3.17.1' },
	'xrechnung-ubl': { id: 'xrechnung-ubl', title: 'XRechnung 3.0', version: '2.6.0' },
	'xrechnung-cii': { id: 'xrechnung-cii', title: 'XRechnung 3.0', version: '2.6.0' },
}

const EN16931 = 'urn:cen.eu:en16931:2017'

/**
 * The rule sets a document has to meet, judged by what it says about itself.
 *
 * The rules of EN 16931 apply to a document that claims the standard itself or a specification
 * built on it as "compliant" (a CIUS such as XRechnung, Peppol BIS Billing or the ZUGFeRD
 * profile BASIC). They do not apply to the ZUGFeRD profiles MINIMUM and BASIC WL, which leave
 * the standard's required lines out, nor to an extension that only claims to be "conformant",
 * nor to the revised standard of 2026, for which these are not the rules.
 */
export function applicableRuleSets(detection: Detection): RuleSetId[] {
	const invoice = detection.kind === 'invoice' || detection.kind === 'creditNote'
	if (!invoice || (detection.syntax !== 'ubl' && detection.syntax !== 'cii')) return []
	const specification = detection.specification?.trim() ?? ''
	if (specification !== EN16931 && !specification.startsWith(`${EN16931}#compliant#`)) return []
	const sets: RuleSetId[] = [detection.syntax === 'ubl' ? 'en16931-ubl' : 'en16931-cii']
	// the XRechnung rule files in /rules are those for XRechnung 3.0
	if (/:xrechnung_3\.0(#|$)/.test(specification)) {
		sets.push(detection.syntax === 'ubl' ? 'xrechnung-ubl' : 'xrechnung-cii')
	}
	return sets
}

/**
 * The configuration of the KoSIT validator, which says how serious a broken rule is in an
 * XRechnung (levels.ts). The file is in /rules/kosit-validator-configuration.
 */
export const LEVEL_CONFIGURATION = { product: 'XRechnung 3.0.2', release: '2026-08-31' }

/**
 * Whether the levels of that configuration are to be looked up for a document. Its scenarios
 * that set levels are all for XRechnung 3.0, the documents the XRechnung rules apply to.
 */
export function hasConfiguredLevels(detection: Detection): boolean {
	return applicableRuleSets(detection).some((id) => id === 'xrechnung-ubl' || id === 'xrechnung-cii')
}

/**
 * The XML schema a document is checked against before the rules. It goes with the rules: the
 * schema files in /rules/schemas are the ones EN 16931 builds on, so a document outside the
 * standard (a ZUGFeRD profile with its own schema) is not measured against them.
 */
export function applicableSchema(detection: Detection): SchemaId | null {
	if (applicableRuleSets(detection).length === 0) return null
	return detection.syntax === 'ubl' ? 'ubl-2.1' : 'cii-d16b'
}
