// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2027 Alexander Graef

import { describe, expect, it } from 'vitest'
import { RULE_PAGES } from '../src/core/validation/rule-links.data.ts'
import { ruleLink } from '../src/core/validation/rule-links.ts'
import { RULE_SETS, type RuleSetId } from '../src/core/validation/rule-sets.ts'
import { groupFindings } from '../src/view/validation-view.ts'
import { loadRulesFromDisk } from '../tools/node-rules.ts'

/** The numbers of the rules in the files of a rule set. */
async function numbers(id: RuleSetId): Promise<Set<string>> {
	const source = await loadRulesFromDisk(id)
	const found = new Set<string>()
	for (const text of [source.main, ...Object.values(source.includes)])
		for (const match of text.matchAll(/<(?:\w+:)?(?:assert|report)\b[^>]*?\bid="([^"]+)"/g)) found.add(match[1]!)
	return found
}

describe('the page of a rule at its publisher', () => {
	it('leads to the page of a rule of Peppol BIS Billing', () => {
		expect(ruleLink('peppol-billing', 'PEPPOL-EN16931-R061')).toEqual({
			url: 'https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-peppol/PEPPOL-EN16931-R061/',
			publisher: 'OpenPeppol',
			forUbl: false,
		})
		expect(ruleLink('peppol-billing', 'DE-R-015')?.url).toBe('https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-peppol/DE-R-015/')
	})

	it('leads to the page of a rule of the other Peppol documents', () => {
		expect(ruleLink('peppol-t01', 'PEPPOL-T01-B07204')?.url).toBe('https://docs.peppol.eu/poacc/upgrade-3/rules/PEPPOL-T01-B07204/')
		expect(ruleLink('peppol-t76', 'PEPPOL-T76-R001')?.url).toBe('https://docs.peppol.eu/poacc/upgrade-3/rules/PEPPOL-T76-R001/')
		// two rules of the invoice response have no page
		expect(ruleLink('peppol-t111', 'PEPPOL-T111-R006')).toBeUndefined()
	})

	it('leads to the page of a rule of EN 16931 for UBL', () => {
		expect(ruleLink('en16931-ubl', 'BR-CO-10')).toEqual({
			url: 'https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-tc434/BR-CO-10/',
			publisher: 'OpenPeppol',
			forUbl: false,
		})
		expect(ruleLink('en16931-ubl', 'UBL-CR-001')?.url).toBe('https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-tc434/UBL-CR-001/')
		// OpenPeppol lists no page for the rules on the taxes of the Canary Islands
		expect(ruleLink('en16931-ubl', 'BR-IG-01')).toBeUndefined()
	})

	it('says so where the page describes a rule for UBL and the document is not UBL', () => {
		expect(ruleLink('en16931-cii', 'BR-CO-10')).toEqual({
			url: 'https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-tc434/BR-CO-10/',
			publisher: 'OpenPeppol',
			forUbl: true,
		})
		expect(ruleLink('facturx-en16931', 'BR-CO-10')?.forUbl).toBe(true)
		// a rule on the syntax of the Cross Industry Invoice has no page anywhere
		expect(ruleLink('en16931-cii', 'CII-SR-001')).toBeUndefined()
		// nor has a rule of Factur-X's own
		expect(ruleLink('facturx-extended', 'BR-FXEXT-AE-08rev')).toBeUndefined()
	})

	it('leads to Peppol for the rules XRechnung has taken over under their Peppol numbers', () => {
		expect(ruleLink('xrechnung-ubl', 'PEPPOL-EN16931-R001')).toEqual({
			url: 'https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-peppol/PEPPOL-EN16931-R001/',
			publisher: 'OpenPeppol',
			forUbl: false,
		})
		expect(ruleLink('xrechnung-cii', 'PEPPOL-EN16931-R001')?.forUbl).toBe(true)
		// KoSIT has no pages for the rules of XRechnung's own
		expect(ruleLink('xrechnung-ubl', 'BR-DE-1')).toBeUndefined()
		expect(ruleLink('xrechnung-cii', 'BR-DE-1')).toBeUndefined()
	})

	it('has nothing where the publisher has no pages for single rules', () => {
		for (const id of ['orderx-basic', 'orderx-comfort', 'orderx-extended', 'zugferd-1'] as const) {
			expect(RULE_PAGES[id]).toBeUndefined()
			expect(ruleLink(id, 'BR-01')).toBeUndefined()
		}
		// a rule without a number, a rule set nobody knows, a number that is none
		expect(ruleLink('peppol-billing', '')).toBeUndefined()
		expect(ruleLink('something', 'BR-01')).toBeUndefined()
		expect(ruleLink('toString', 'BR-01')).toBeUndefined()
		expect(ruleLink('peppol-billing', '../x')).toBeUndefined()
		expect(ruleLink('peppol-billing', 'A B')).toBeUndefined()
	})

	it('names only rules that the rule files have', async () => {
		for (const [id, pages] of Object.entries(RULE_PAGES) as [RuleSetId, NonNullable<(typeof RULE_PAGES)[RuleSetId]>][]) {
			expect(RULE_SETS[id], id).toBeDefined()
			expect(pages.base, id).toMatch(/^https:\/\/docs\.peppol\.eu\/poacc\/[a-z0-9./-]+\/$/)
			const own = await numbers(id)
			for (const number of `${pages.only ?? ''} ${pages.except ?? ''}`.split(' ').filter(Boolean)) expect(own.has(number), `${id} ${number}`).toBe(true)
			// and at least one rule of the set does get a link
			expect([...own].some((number) => ruleLink(id, number)), id).toBe(true)
		}
	})

	it('goes with the findings of a check', () => {
		const finding = { severity: 'fatal' as const, message: 'Mandate reference MUST be provided for direct debit.', location: '/Invoice/cac:PaymentMeans' }
		const groups = groupFindings([
			{ ...finding, ruleSet: 'peppol-billing', id: 'PEPPOL-EN16931-R061' },
			{ ...finding, ruleSet: 'peppol-billing', id: 'PEPPOL-EN16931-R061', location: '/Invoice/cac:PaymentMeans[2]' },
			{ ...finding, ruleSet: 'xrechnung-ubl', id: 'BR-DE-1' },
			{ ...finding, ruleSet: 'orderx-basic', id: '' },
		])
		expect(groups.map((group) => [group.id, group.link?.url])).toEqual([
			['', undefined],
			['BR-DE-1', undefined],
			['PEPPOL-EN16931-R061', 'https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-peppol/PEPPOL-EN16931-R061/'],
		])
	})
})

describe('the documentation of a rule set', () => {
	it('is named for every rule set', () => {
		for (const set of Object.values(RULE_SETS)) expect(set.documentation, set.id).toMatch(/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9./-]*$/)
		expect(RULE_SETS['peppol-t01'].documentation).toBe('https://docs.peppol.eu/poacc/upgrade-3/')
		expect(RULE_SETS['facturx-extended'].documentation).toBe('https://www.ferd-net.de/standards/zugferd')
	})
})
