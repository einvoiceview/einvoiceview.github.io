// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Which published rule sets the viewer has, and which of them apply to a document. This module
// is small on purpose: the page needs it to decide whether to offer a check at all, before the
// engine and the rules themselves are loaded.

import type { Detection } from '../detect.ts'

/** The rule sets of ZUGFeRD 2 and Factur-X, one for each profile. Each has an XML schema of its own under the same name. */
export type FacturXId = 'facturx-minimum' | 'facturx-basicwl' | 'facturx-basic' | 'facturx-en16931' | 'facturx-extended'

/** The rule sets of Order-X, one for each profile, each with an XML schema of its own under the same name. */
export type OrderXId = 'orderx-basic' | 'orderx-comfort' | 'orderx-extended'

/** The rule sets of Peppol BIS 3: one for invoices and credit notes, and one for each other kind of document. */
export type PeppolId =
	| 'peppol-billing'
	| 'peppol-t01'
	| 'peppol-t16'
	| 'peppol-t19'
	| 'peppol-t58'
	| 'peppol-t71'
	| 'peppol-t76'
	| 'peppol-t77'
	| 'peppol-t110'
	| 'peppol-t111'
	| 'peppol-t114'
	| 'peppol-t115'
	| 'peppol-t116'

export type RuleSetId = 'en16931-ubl' | 'en16931-cii' | 'xrechnung-ubl' | 'xrechnung-cii' | FacturXId | PeppolId | OrderXId | 'zugferd-1'

/**
 * The XML schemas the viewer has: UBL 2.1 for invoice, credit note and most documents around an
 * order, UBL 2.3 for the three that Peppol defines on it, the Cross Industry Invoice D16B, the
 * schema of each profile of ZUGFeRD 2 and Factur-X and of Order-X (each a cut of the UN/CEFACT
 * message down to what the profile uses), and the schema of ZUGFeRD 1.0.
 */
export type SchemaId = 'ubl-2.1' | 'ubl-2.3' | 'cii-d16b' | FacturXId | OrderXId | 'zugferd-1'

export interface RuleSetInfo {
	id: RuleSetId
	/** The specification the rules belong to. */
	title: string
	/** The version of the rule files, as their publisher numbers it. */
	version: string
	/** Where the publisher of the rules documents them. */
	documentation: string
}

// The pages on which the publishers document their rules. The rule files of EN 16931 are CEN's,
// published in a repository of the European Commission; XRechnung is KoSIT's, ZUGFeRD and Order-X
// are FeRD's (with FNFE, as Factur-X), Peppol's are OpenPeppol's. Each was opened on 01.01.2027.
const DOCUMENTATION = {
	en16931: 'https://github.com/ConnectingEurope/eInvoicing-EN16931',
	xrechnung: 'https://xeinkauf.de/xrechnung/',
	zugferd: 'https://www.ferd-net.de/standards/zugferd',
	orderx: 'https://www.ferd-net.de/standards/order-x',
	peppolBilling: 'https://docs.peppol.eu/poacc/billing/3.0/',
	peppol: 'https://docs.peppol.eu/poacc/upgrade-3/',
}

const FACTURX_TITLES: Record<FacturXId, string> = {
	'facturx-minimum': 'ZUGFeRD / Factur-X MINIMUM',
	'facturx-basicwl': 'ZUGFeRD / Factur-X BASIC WL',
	'facturx-basic': 'ZUGFeRD / Factur-X BASIC',
	'facturx-en16931': 'ZUGFeRD / Factur-X EN 16931',
	'facturx-extended': 'ZUGFeRD / Factur-X EXTENDED',
}

/** The version of the ZUGFeRD and Factur-X files in /rules: ZUGFeRD 2.6.0, which is Factur-X 1.10.0. */
const FACTURX_VERSION = '2.6.0 / 1.10.0'

const ORDERX_TITLES: Record<OrderXId, string> = {
	'orderx-basic': 'Order-X BASIC',
	'orderx-comfort': 'Order-X COMFORT',
	'orderx-extended': 'Order-X EXTENDED',
}

const ORDERX_VERSION = '1.0'

/**
 * The documents of Peppol BIS 3 other than invoices, by the name each has in its specification
 * identifier ("urn:fdc:peppol.eu:poacc:trns:order:3"), with the rule set for it. The number after
 * the T is the one Peppol gives the kind of document.
 */
const PEPPOL_TRANSACTIONS: Record<string, { id: PeppolId; title: string }> = {
	order: { id: 'peppol-t01', title: 'Peppol BIS 3 Order' },
	despatch_advice: { id: 'peppol-t16', title: 'Peppol BIS 3 Despatch Advice' },
	catalogue: { id: 'peppol-t19', title: 'Peppol BIS 3 Catalogue' },
	catalogue_response: { id: 'peppol-t58', title: 'Peppol BIS 3 Catalogue Response' },
	mlr: { id: 'peppol-t71', title: 'Peppol BIS 3 Message Level Response' },
	order_response: { id: 'peppol-t76', title: 'Peppol BIS 3 Order Response' },
	punch_out: { id: 'peppol-t77', title: 'Peppol BIS 3 Punch Out' },
	order_agreement: { id: 'peppol-t110', title: 'Peppol BIS 3 Order Agreement' },
	invoice_response: { id: 'peppol-t111', title: 'Peppol BIS 3 Invoice Response' },
	order_change: { id: 'peppol-t114', title: 'Peppol BIS 3 Order Change' },
	order_cancellation: { id: 'peppol-t115', title: 'Peppol BIS 3 Order Cancellation' },
	order_response_advanced: { id: 'peppol-t116', title: 'Peppol BIS 3 Order Response Advanced' },
}

/** The release of Peppol's rules for documents other than invoices, and of those for invoices. */
const PEPPOL_VERSION = '3.0.17'
const PEPPOL_BILLING_VERSION = '3.0.22'

const each = <Id extends string, Value>(ids: Id[], value: (id: Id) => Value): Record<Id, Value> =>
	Object.fromEntries(ids.map((id) => [id, value(id)])) as Record<Id, Value>

const FACTURX_IDS = Object.keys(FACTURX_TITLES) as FacturXId[]
const ORDERX_IDS = Object.keys(ORDERX_TITLES) as OrderXId[]

export const SCHEMAS: Record<SchemaId, { id: SchemaId; title: string }> = {
	'ubl-2.1': { id: 'ubl-2.1', title: 'UBL 2.1' },
	'ubl-2.3': { id: 'ubl-2.3', title: 'UBL 2.3' },
	'cii-d16b': { id: 'cii-d16b', title: 'UN/CEFACT CII D16B' },
	...each(FACTURX_IDS, (id) => ({ id, title: `${FACTURX_TITLES[id]} ${FACTURX_VERSION}` })),
	...each(ORDERX_IDS, (id) => ({ id, title: `${ORDERX_TITLES[id]} ${ORDERX_VERSION}` })),
	'zugferd-1': { id: 'zugferd-1', title: 'ZUGFeRD 1.0' },
}

// The rule files are in /rules, with their origin and licenses in /rules/README.md.
export const RULE_SETS: Record<RuleSetId, RuleSetInfo> = {
	'en16931-ubl': { id: 'en16931-ubl', title: 'EN 16931', version: '1.3.17.1', documentation: DOCUMENTATION.en16931 },
	'en16931-cii': { id: 'en16931-cii', title: 'EN 16931', version: '1.3.17.1', documentation: DOCUMENTATION.en16931 },
	'xrechnung-ubl': { id: 'xrechnung-ubl', title: 'XRechnung 3.0', version: '2.6.0', documentation: DOCUMENTATION.xrechnung },
	'xrechnung-cii': { id: 'xrechnung-cii', title: 'XRechnung 3.0', version: '2.6.0', documentation: DOCUMENTATION.xrechnung },
	...each(FACTURX_IDS, (id) => ({ id, title: FACTURX_TITLES[id], version: FACTURX_VERSION, documentation: DOCUMENTATION.zugferd })),
	'peppol-billing': {
		id: 'peppol-billing',
		title: 'Peppol BIS Billing 3.0',
		version: PEPPOL_BILLING_VERSION,
		documentation: DOCUMENTATION.peppolBilling,
	},
	...(Object.fromEntries(
		Object.values(PEPPOL_TRANSACTIONS).map((entry) => [entry.id, { ...entry, version: PEPPOL_VERSION, documentation: DOCUMENTATION.peppol }]),
	) as Record<Exclude<PeppolId, 'peppol-billing'>, RuleSetInfo>),
	...each(ORDERX_IDS, (id) => ({ id, title: ORDERX_TITLES[id], version: ORDERX_VERSION, documentation: DOCUMENTATION.orderx })),
	'zugferd-1': { id: 'zugferd-1', title: 'ZUGFeRD 1.0', version: '1.0', documentation: DOCUMENTATION.zugferd },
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

/** The profile of Order-X a document belongs to, as the rule set for it, or null. */
export function orderXProfile(detection: Detection): OrderXId | null {
	if (detection.syntax !== 'cio') return null
	const named = /order-x\.eu:1p0:([a-z0-9]+)$/.exec(detection.specification?.trim().toLowerCase() ?? '')
	const id = named ? `orderx-${named[1]}` : ''
	return ORDERX_IDS.find((profile) => profile === id) ?? null
}

/** Peppol defines order change, order cancellation and the advanced order response on UBL 2.3, its other documents on UBL 2.1. */
const ON_UBL_23 = new Set<RuleSetId>(['peppol-t114', 'peppol-t115', 'peppol-t116'])

/**
 * The rule set of Peppol BIS 3 for a document that is no invoice, or null. The kind of document
 * stands in the specification identifier, which may go on after the version number.
 */
function peppolTransaction(detection: Detection): PeppolId | null {
	if (detection.syntax !== 'ubl') return null
	const named = /^urn:fdc:peppol\.eu:poacc:trns:([a-z_]+):3(?![0-9.])/.exec(detection.specification?.trim() ?? '')
	return (named && PEPPOL_TRANSACTIONS[named[1]!]?.id) ?? null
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
 * allows. What both say about the same place is reported once (index.ts). In the same way an
 * invoice of Peppol BIS Billing has the rules of the standard and those of Peppol to meet.
 *
 * The other documents have one rule set each: those of Peppol BIS 3 by their kind, an Order-X
 * order by its profile, a ZUGFeRD 1.0 invoice whatever its profile, for which one rule file has
 * the rules of all three.
 */
export function applicableRuleSets(detection: Detection): RuleSetId[] {
	if (detection.syntax === 'zugferd1') return ['zugferd-1']
	const order = orderXProfile(detection)
	if (order) return [order]
	const transaction = peppolTransaction(detection)
	if (transaction) return [transaction]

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
		// Peppol BIS Billing is written in UBL
		if (detection.syntax === 'ubl' && /#compliant#urn:fdc:peppol\.eu:2017:poacc:billing:3\.0(#|$)/.test(specification)) {
			sets.push('peppol-billing')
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
 * The schema files in /rules/schemas for UBL and CII are the ones EN 16931 and Peppol build on;
 * Peppol names the version of UBL for each kind of document.
 * A ZUGFeRD or Factur-X profile has a schema of its own, narrower than the Cross Industry
 * Invoice. An invoice of the profiles BASIC and EN 16931 is both, under the standard and of a
 * profile, and is measured against both schemas. Order-X has a schema for each profile, ZUGFeRD
 * 1.0 one for all.
 */
export function applicableSchemas(detection: Detection): SchemaId[] {
	const sets = applicableRuleSets(detection)
	const schemas: SchemaId[] = []
	const transaction = peppolTransaction(detection)
	if (transaction) schemas.push(ON_UBL_23.has(transaction) ? 'ubl-2.3' : 'ubl-2.1')
	if (sets.includes('en16931-ubl')) schemas.push('ubl-2.1')
	if (sets.includes('en16931-cii')) schemas.push('cii-d16b')
	const profile = facturXProfile(detection) ?? orderXProfile(detection)
	if (profile) schemas.push(profile)
	if (sets.includes('zugferd-1')) schemas.push('zugferd-1')
	return schemas
}
