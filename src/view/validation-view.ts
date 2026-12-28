// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Arranges the findings of a check for a reader: one entry per rule that failed, errors first,
// with every place where that rule failed. The rules of Order-X and of ZUGFeRD 1.0 have no
// numbers; there a rule is known by its wording.

import type { Finding, Severity } from '../core/validation/index.ts'

export interface FindingGroup {
	id: string
	severity: Severity
	/** The level the rule file gives the rule, where the finding is shown with another one. */
	publishedSeverity?: Severity
	message: string
	ruleSet: string
	locations: string[]
}

const ORDER: Record<Severity, number> = { fatal: 0, warning: 1, information: 2 }

export function groupFindings(findings: Finding[]): FindingGroup[] {
	const groups = new Map<string, FindingGroup>()
	for (const finding of findings) {
		const key = `${finding.ruleSet} ${finding.id || finding.message}`
		const group = groups.get(key)
		if (group) group.locations.push(finding.location)
		else groups.set(key, { ...finding, locations: [finding.location] })
	}
	return [...groups.values()].sort(
		(a, b) => ORDER[a.severity] - ORDER[b.severity] || a.id.localeCompare(b.id) || a.message.localeCompare(b.message),
	)
}

/** How many rules failed, by severity. A rule that failed in ten places counts once. */
export function summarize(findings: Finding[]): Record<Severity, number> {
	const counts: Record<Severity, number> = { fatal: 0, warning: 0, information: 0 }
	for (const group of groupFindings(findings)) counts[group.severity]++
	return counts
}
