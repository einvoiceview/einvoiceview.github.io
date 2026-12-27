// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// How serious a broken rule is, the way the German validator for XRechnung sees it.
//
// A rule file marks each rule as an error or a warning. The validator of the KoSIT, which is what
// an XRechnung is measured against in practice, does not take these marks as they are. Its
// configuration sorts a document into a scenario (XRechnung in UBL, the extension, an invoice
// under the Clean Vehicles Directive ...) and gives single rules another level there: a unit
// code outside the code list is an error to the rules of EN 16931 and a warning in an XRechnung;
// lines within lines are a warning to the rules and an error in an XRechnung.
//
// The configuration is in /rules/kosit-validator-configuration, as published. This module reads
// it as data: the scenarios, the expression that says whether a document belongs to one, and
// the levels it sets.

import { engine } from './engine.ts'
import type { Finding } from './evaluate.ts'
import type { Severity } from './schematron.ts'

const SCENARIOS = 'http://www.xoev.de/de/validator/framework/1/scenarios'

export interface Scenario {
	name: string
	/** Says whether a document belongs to the scenario: an XPath expression that is true or false. */
	match: string
	/** The namespaces the expression uses, by prefix. */
	namespaces: Record<string, string>
	/** The level the scenario gives single rules, by the rule's identifier. */
	levels: Map<string, Severity>
}

export interface LevelConfiguration {
	name: string
	scenarios: Scenario[]
}

// the configuration's words for the levels, and the evaluator's
const LEVELS: Record<string, Severity> = { error: 'fatal', warning: 'warning', information: 'information' }

function children(parent: Element, name: string): Element[] {
	return Array.from(parent.childNodes).filter(
		(node): node is Element => node.nodeType === 1 && (node as Element).namespaceURI === SCENARIOS && (node as Element).localName === name,
	)
}

const text = (element: Element | undefined): string => (element?.textContent ?? '').trim()

/** Reads the scenario file of the validator configuration. */
export function readConfiguration(source: string): LevelConfiguration {
	const root = new DOMParser().parseFromString(source, 'application/xml').documentElement
	if (root.namespaceURI !== SCENARIOS || root.localName !== 'scenarios') {
		throw new Error('This is not the scenario file of a validator configuration')
	}
	const scenarios = children(root, 'scenario').map((scenario) => {
		const levels = new Map<string, Severity>()
		for (const report of children(scenario, 'createReport')) {
			for (const custom of children(report, 'customLevel')) {
				const level = LEVELS[custom.getAttribute('level') ?? '']
				// refused, so that a level this code does not know is noticed when the file is updated
				if (!level) throw new Error(`The level "${custom.getAttribute('level')}" of the validator configuration is not known`)
				for (const id of text(custom).split(/\s+/).filter(Boolean)) levels.set(id, level)
			}
		}
		return {
			name: text(children(scenario, 'name')[0]),
			match: text(children(scenario, 'match')[0]),
			namespaces: Object.fromEntries(children(scenario, 'namespace').map((entry) => [entry.getAttribute('prefix') ?? '', text(entry)])),
			levels,
		}
	})
	return { name: text(children(root, 'name')[0]), scenarios }
}

/** The scenario a document belongs to: the first whose expression is true for it. */
export function scenarioOf(configuration: LevelConfiguration, document: Document): Scenario | null {
	for (const scenario of configuration.scenarios) {
		const matches = engine.evaluateXPathToBoolean(scenario.match, document, null, null, {
			namespaceResolver: (prefix: string) => scenario.namespaces[prefix] ?? null,
			language: engine.evaluateXPath.XPATH_3_1_LANGUAGE,
		})
		if (matches) return scenario
	}
	return null
}

/**
 * Gives the findings the levels of a scenario. A finding whose level changes keeps the level its
 * rule file gave it as `publishedSeverity`. Returns how many findings changed.
 */
export function applyLevels(findings: Finding[], scenario: Scenario): number {
	let changed = 0
	for (const finding of findings) {
		const level = scenario.levels.get(finding.id)
		if (level === undefined || level === finding.severity) continue
		finding.publishedSeverity = finding.severity
		finding.severity = level
		changed++
	}
	return changed
}
