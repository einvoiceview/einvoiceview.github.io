// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Which published rule sets the viewer has, and which of them apply to a document. This module
// is small on purpose: the page needs it to decide whether to offer a check at all, before the
// engine and the rules themselves are loaded.

import type { Detection } from '../detect.ts'

export type RuleSetId = 'en16931-ubl' | 'en16931-cii' | 'xrechnung-ubl' | 'xrechnung-cii'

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
