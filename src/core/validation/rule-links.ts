// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2027 Alexander Graef

// Where a reader finds a rule described by the organization that publishes it.
//
// OpenPeppol has a page for every rule of its own and for every rule of EN 16931 as it applies to
// UBL. Nobody else has pages for single rules: CEN, KoSIT, FeRD and FNFE publish rule files and
// specifications as documents. So a rule gets a link where OpenPeppol has a page for it, and each
// rule set has the address of its publisher's documentation (rule-sets.ts).
//
// Which rules have a page is not guessed from the number of the rule: rule-links.data.ts is
// written from the lists of rules at docs.peppol.eu (tools/rule-links.ts).

import { RULE_PAGES } from './rule-links.data.ts'
import type { RuleSetId } from './rule-sets.ts'

/** The pages for the rules of one rule set. */
export interface RulePages {
	/** The address of a rule's page is this, the number of the rule and a slash. */
	base: string
	/**
	 * The pages describe the rules as they apply to UBL, and the rule set is one for the Cross
	 * Industry Invoice. The rule is the same, the places the page names are those of UBL.
	 */
	forUbl?: true
	/** Where given: the rules that have a page, separated by spaces. Otherwise all have one. */
	only?: string
	/** Rules without a page, separated by spaces. */
	except?: string
}

export interface RuleLink {
	url: string
	publisher: string
	/** The page describes the rule for UBL, the document is not UBL. */
	forUbl: boolean
}

const PUBLISHER = 'OpenPeppol'
const lists = new Map<string, Set<string>>()

function listed(text: string): Set<string> {
	let list = lists.get(text)
	if (!list) lists.set(text, (list = new Set(text.split(' '))))
	return list
}

/**
 * The page on which the publisher describes a rule, if there is one.
 *
 * @param ruleSet  The rule set the rule belongs to, as a finding names it.
 * @param id  The number of the rule. Rules without a number have no page.
 */
export function ruleLink(ruleSet: string, id: string): RuleLink | undefined {
	const pages = Object.hasOwn(RULE_PAGES, ruleSet) ? RULE_PAGES[ruleSet as RuleSetId] : undefined
	if (!pages || !/^[A-Za-z0-9._-]+$/.test(id)) return undefined
	if (pages.only !== undefined && !listed(pages.only).has(id)) return undefined
	if (pages.except !== undefined && listed(pages.except).has(id)) return undefined
	return { url: `${pages.base}${id}/`, publisher: PUBLISHER, forUbl: pages.forUbl === true }
}
