// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The check of the document that is shown: what the viewer finds out on its own at once (the
// recalculation, the look at identifiers and dates), and the check against schema and rules,
// which starts by itself as soon as the document is on the page and runs beside it. The tab of
// the check shows how many errors and warnings there are, before anyone opens it.

import { computed, shallowRef, watch, type ComputedRef, type Ref } from 'vue'
import { checkPlausibility } from './core/invoice/plausibility.ts'
import { recalculate, scopeOf, scopeOfOrder } from './core/invoice/recalculate.ts'
import type { LoadedEntry } from './core/load.ts'
import type { ValidationReport } from './core/validation/index.ts'
import { applicableRuleSets } from './core/validation/rule-sets.ts'
import { t } from './i18n.ts'
import { format } from './view/index.ts'
import { describeRemarks, type RemarkRow } from './view/plausibility-view.ts'
import { describeDifferences, type DifferenceRow } from './view/recalculation-view.ts'
import { countForTab } from './view/validation-view.ts'

/** Where the check against schema and rules stands. */
export type RuleCheck =
	/** No schema and no rules apply to the document. */
	| { status: 'none' }
	/** The file is so large that the check waits until the tab is opened. */
	| { status: 'waiting' }
	| { status: 'running' }
	| { status: 'failed' }
	| { status: 'done'; report: ValidationReport }

export interface Check {
	recalculation: ReturnType<typeof recalculate> | null
	differences: DifferenceRow[]
	plausibility: ReturnType<typeof checkPlausibility> | null
	remarks: RemarkRow[]
	rules: RuleCheck
	/**
	 * Errors and warnings together, as the tab states them: amounts that do not follow, remarks on
	 * identifiers and dates, breaches of a schema, and rules broken as an error or a warning. Null
	 * while the rules are not checked through.
	 */
	count: number | null
}

/**
 * A file up to this size is checked unasked. A larger one is checked when its tab is opened: its
 * check can take minutes, which nobody should pay for who only wants to read.
 */
const UNASKED_LIMIT = 4_000_000

// the day on the visitor's calendar, for the question whether an invoice is dated in the future
function today(): string {
	const now = new Date()
	const two = (value: number): string => String(value).padStart(2, '0')
	return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

/** After the browser has drawn what is on the page now. */
function afterPaint(task: () => void): void {
	if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(task, 0))
	else setTimeout(task, 0)
}

/**
 * @param entry  The document that is shown, or null.
 * @returns      Its check, null where there is no document, and what starts a check that waits.
 */
export function useCheck(entry: Ref<LoadedEntry | null>): { check: ComputedRef<Check | null>; start: () => void } {
	const rules = shallowRef<RuleCheck>({ status: 'none' })
	let waiting: (() => void) | null = null

	watch(
		entry,
		(current, _previous, onCleanup) => {
			// a check that still runs for the document shown before is called off
			const cancellation = { cancelled: false }
			onCleanup(() => {
				cancellation.cancelled = true
			})
			waiting = null
			const document = current?.xml?.document
			const detection = current?.detection
			if (!current || !document || !detection || applicableRuleSets(detection).length === 0) {
				rules.value = { status: 'none' }
				return
			}
			const run = async (): Promise<void> => {
				if (cancellation.cancelled) return
				rules.value = { status: 'running' }
				try {
					// the engine, the rules and the schema library are loaded only now
					const { checkDocument } = await import('./validation.ts')
					const report = await checkDocument(document, detection, current.bytes, cancellation)
					if (!cancellation.cancelled) rules.value = { status: 'done', report }
				} catch {
					if (!cancellation.cancelled) rules.value = { status: 'failed' }
				}
			}
			if (current.bytes.length > UNASKED_LIMIT) {
				rules.value = { status: 'waiting' }
				waiting = () => void run()
			} else {
				rules.value = { status: 'running' }
				afterPaint(() => void run())
			}
		},
		{ immediate: true },
	)

	const own = computed(() => {
		const current = entry.value
		if (!current?.detection) return null
		const recalculation = current.invoice
			? recalculate(current.invoice, scopeOf(current.detection))
			: current.order
				? recalculate(current.order, scopeOfOrder(current.detection))
				: null
		const currency = current.invoice?.currency ?? current.order?.currency ?? null
		const plausibility = current.invoice ? checkPlausibility(current.invoice, today()) : null
		return {
			recalculation,
			differences: recalculation ? describeDifferences(recalculation.differences, currency, t, format) : [],
			plausibility,
			remarks: plausibility ? describeRemarks(plausibility.remarks, t, format) : [],
		}
	})

	const check = computed<Check | null>(() => {
		const found = own.value
		if (!found) return null
		const state = rules.value
		const known = state.status === 'none' || state.status === 'done'
		return {
			...found,
			rules: state,
			count: known ? countForTab(found.differences.length, found.remarks.length, state.status === 'done' ? state.report : null) : null,
		}
	})

	return {
		check,
		start: () => {
			const begin = waiting
			waiting = null
			begin?.()
		},
	}
}
