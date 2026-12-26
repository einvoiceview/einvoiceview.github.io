// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Checks a document against a compiled rule set and says what failed, where, and what could
// not be checked.

import { engine, LANGUAGE } from './engine.ts'
import { prepare, type CompiledRules, type MessagePart, type Rule, type Severity } from './schematron.ts'

export interface Finding {
	ruleSet: string
	/** The identifier of the rule, such as "BR-02". */
	id: string
	severity: Severity
	/** The rule's own text. */
	message: string
	/** Where in the document the rule failed, as a path of element names. */
	location: string
}

/**
 * A rule that raised an error instead of an answer. The rules are written for documents that
 * are valid against the XML schema; on one that is not (an element twice, text where a number
 * belongs) an expression can fail. That rule is skipped, the others still count.
 */
export interface Unevaluated {
	ruleSet: string
	id: string
	location: string
	reason: string
}

export interface RuleSetResult {
	findings: Finding[]
	unevaluated: Unevaluated[]
}

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** Evaluating can take a second or more. This long it runs before it lets the page breathe. */
const SLICE_MILLISECONDS = 40

/** A path of element names to a node, with the position where a name occurs more than once. */
export function describeLocation(node: Node): string {
	if (node.nodeType === 9) return '/'
	if (node.nodeType === 2) {
		const attribute = node as Attr
		return `${attribute.ownerElement ? describeLocation(attribute.ownerElement) : ''}/@${attribute.name}`
	}
	const steps: string[] = []
	for (let current: Node | null = node; current && current.nodeType === 1; current = current.parentNode) {
		const element = current as Element
		let position = 1
		let twins = 0
		for (let sibling = element.parentNode?.firstChild ?? null; sibling; sibling = sibling.nextSibling) {
			if (sibling.nodeType !== 1 || (sibling as Element).tagName !== element.tagName) continue
			twins++
			if (sibling === element) position = twins
		}
		steps.unshift(twins > 1 ? `${element.tagName}[${position}]` : element.tagName)
	}
	return `/${steps.join('/')}`
}

function reason(error: unknown): string {
	const text = error instanceof Error ? error.message : String(error)
	return (text.split('\n')[0] ?? '').slice(0, 200)
}

export async function validate(rules: CompiledRules, document: Document): Promise<RuleSetResult> {
	const options = {
		namespaceResolver: (prefix: string) => rules.namespaces[prefix] ?? null,
		language: LANGUAGE,
		moduleImports: rules.moduleImports,
	}
	const findings: Finding[] = []
	const unevaluated: Unevaluated[] = []
	let sliceStart = performance.now()

	const text = (parts: MessagePart[], rule: Rule, node: Node): string =>
		parts
			.map((part) => {
				if (typeof part === 'string') return part
				if ('name' in part) return node.nodeName
				try {
					return engine.evaluateXPathToString(prepare(part.select, rules, rule.variables), node, null, null, options)
				} catch {
					return ''
				}
			})
			.join('')
			.replace(/\s+/g, ' ')
			.trim()

	for (const pattern of rules.patterns) {
		// Within a pattern, a node is checked by the first rule whose context it matches.
		const taken = new Set<Node>()
		for (const rule of pattern.rules) {
			let nodes: Node[]
			try {
				nodes = engine.evaluateXPathToNodes(prepare(rule.selection, rules, []), document, null, null, options)
			} catch (error) {
				for (const check of rule.checks) {
					unevaluated.push({ ruleSet: rules.id, id: check.id, location: '/', reason: reason(error) })
				}
				continue
			}
			for (const node of nodes) {
				if (taken.has(node)) continue
				taken.add(node)
				for (const check of rule.checks) {
					try {
						const holds = engine.evaluateXPathToBoolean(
							prepare(check.test, rules, rule.variables),
							node,
							null,
							null,
							options,
						)
						if (holds === check.report) {
							findings.push({
								ruleSet: rules.id,
								id: check.id,
								severity: check.severity,
								message: text(check.message, rule, node),
								location: describeLocation(node),
							})
						}
					} catch (error) {
						unevaluated.push({
							ruleSet: rules.id,
							id: check.id,
							location: describeLocation(node),
							reason: reason(error),
						})
					}
				}
			}
			if (performance.now() - sliceStart > SLICE_MILLISECONDS) {
				await pause()
				sliceStart = performance.now()
			}
		}
	}
	return { findings, unevaluated }
}
