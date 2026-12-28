// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Which published rule sets the viewer has, and which of them apply to a document. This module
// is small on purpose: the page needs it to decide whether to offer a check at all, before the
// engine and the rules themselves are loaded.

import type { Detection } from '../detect.ts'

/** The rule sets of ZUGFeRD 2 and Factur-X, one for each profile. Each has an XML schema of its own under the same name. */
export type FacturXId = 'facturx-minimum' | 'facturx-basicwl' | 'facturx-basic' | 'facturx-en16931' | 'facturx-extended'

export type RuleSetId = 'en16931-ubl' | 'en16931-cii' | 'xrechnung-ubl' | 'xrechnung-cii' | FacturXId

/**
 * The XML schemas the viewer has: UBL 2.1 for invoice and credit note, the Cross Industry Invoice
 * D16B, and the schema of each profile of ZUGFeRD 2 and Factur-X, which is a cut of the Cross
 * Industry Invoice down to what the profile uses.
 */
export type SchemaId = 'ubl-2.1' | 'cii-d16b' | FacturXId

const FACTURX_TITLES: Record<FacturXId, string> = {
	'facturx-minimum': 'ZUGFeRD / Factur-X MINIMUM',
	'facturx-basicwl': 'ZUGFeRD / Factur-X BASIC WL',
	'facturx-basic': 'ZUGFeRD / Factur-X BASIC',
	'facturx-en16931': 'ZUGFeRD / Factur-X EN 16931',
	'facturx-extended': 'ZUGFeRD / Factur-X EXTENDED',
}

const FACTURX_IDS = Object.keys(FACTURX_TITLES) as FacturXId[]

/** The version of the ZUGFeRD and Factur-X files in /rules: ZUGFeRD 2.6.0, which is Factur-X 1.10.0. */
const FACTURX_VERSION = '2.6.0 / 1.10.0'

const forEachProfile = <Value>(value: (id: FacturXId) => Value): Record<FacturXId, Value> =>
	Object.fromEntries(FACTURX_IDS.map((id) => [id, value(id)])) as Record<FacturXId, Value>

export const SCHEMAS: Record<SchemaId, { id: SchemaId; title: string }> = {
	'ubl-2.1': { id: 'ubl-2.1', title: 'UBL 2.1' },
	'cii-d16b': { id: 'cii-d16b', title: 'UN/CEFACT CII D16B' },
	...forEachProfile((id) => ({ id, title: `${FACTURX_TITLES[id]} ${FACTURX_VERSION}` })),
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
	...forEachProfile((id) => ({ id, title: FACTURX_TITLES[id], version: FACTURX_VERSION })),
}

const EN16931 = 'urn:cen.eu:en16931:2017'

const FACTURX_PROFILES: Record<string, FacturXId> = {
	minimum: 'facturx-minimum',
	basicwl: 'facturx-basicwl',
	basic: 'facturx-basic',
	en16931: 'facturx-en16931',
	comfort: 'facturx-en16931',
	extended: 'facturx-extended',
}

/**
 * The profile of ZUGFeRD 2 or Factur-X a document belongs to, as the rule set for it, or null.
 *
 * A profile is named at the end of the specification identifier, after "urn:factur-x.eu:1p0:" or
 * the older "urn:zugferd.de:2p0:". The profile EN 16931 has no name of its own there: it is the
 * identifier of the standard and nothing else, so every invoice in CII that claims the plain
 * standard is one of that profile. The identifier is read without regard to case, as the viewer
 * does when it names a document; the rules of the profile then say whether it is written right.
 */
export function facturXProfile(detection: Detection): FacturXId | null {
	const invoice = detection.kind === 'invoice' || detection.kind === 'creditNote'
	if (!invoice || detection.syntax !== 'cii') return null
	const specification = detection.specification?.trim().toLowerCase() ?? ''
	if (specification === EN16931) return 'facturx-en16931'
	const named = /(?:factur-x\.eu:1p0|zugferd\.de:2p0):([a-z0-9]+)$/.exec(specification)
	return (named && FACTURX_PROFILES[named[1]!]) ?? null
}

/**
 * The rule sets a document has to meet, judged by what it says about itself.
 *
 * The rules of EN 16931 apply to a document that claims the standard itself or a specification
 * built on it as "compliant" (a CIUS such as XRechnung, Peppol BIS Billing or the ZUGFeRD
 * profile BASIC). They do not apply to the ZUGFeRD profiles MINIMUM and BASIC WL, which leave
 * the standard's required lines out, nor to an extension that only claims to be "conformant",
 * nor to the revised standard of 2026, for which these are not the rules.
 *
 * An invoice of a ZUGFeRD or Factur-X profile has the rules of that profile to meet as well. For
 * the profiles BASIC and EN 16931 that is on top of the rules of the standard: the profile's file
 * repeats some two hundred of them and adds its own on which elements and codes the profile
 * allows. What both say about the same place is reported once (index.ts).
 */
export function applicableRuleSets(detection: Detection): RuleSetId[] {
	const invoice = detection.kind === 'invoice' || detection.kind === 'creditNote'
	if (!invoice || (detection.syntax !== 'ubl' && detection.syntax !== 'cii')) return []
	const specification = detection.specification?.trim() ?? ''
	const sets: RuleSetId[] = []
	if (specification === EN16931 || specification.startsWith(`${EN16931}#compliant#`)) {
		sets.push(detection.syntax === 'ubl' ? 'en16931-ubl' : 'en16931-cii')
		// the XRechnung rule files in /rules are those for XRechnung 3.0
		if (/:xrechnung_3\.0(#|$)/.test(specification)) {
			sets.push(detection.syntax === 'ubl' ? 'xrechnung-ubl' : 'xrechnung-cii')
		}
	}
	const profile = facturXProfile(detection)
	if (profile) sets.push(profile)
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
 * The XML schemas a document is checked against before the rules. They go with the rules.
 *
 * The schema files in /rules/schemas for UBL and CII are the ones EN 16931 builds on, for a
 * document under the standard. A ZUGFeRD or Factur-X profile has a schema of its own, narrower
 * than the Cross Industry Invoice. An invoice of the profiles BASIC and EN 16931 is both, under
 * the standard and of a profile, and is measured against both schemas.
 */
export function applicableSchemas(detection: Detection): SchemaId[] {
	const sets = applicableRuleSets(detection)
	const schemas: SchemaId[] = []
	if (sets.includes('en16931-ubl')) schemas.push('ubl-2.1')
	if (sets.includes('en16931-cii')) schemas.push('cii-d16b')
	const profile = facturXProfile(detection)
	if (profile) schemas.push(profile)
	return schemas
}
