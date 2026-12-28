<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import type { Detection } from '../core/detect.ts'
import type { Invoice } from '../core/invoice/model.ts'
import { checkPlausibility } from '../core/invoice/plausibility.ts'
import { recalculate, scopeOf, scopeOfOrder } from '../core/invoice/recalculate.ts'
import type { Order } from '../core/order/model.ts'
import type { ValidationReport } from '../core/validation/index.ts'
import { applicableRuleSets } from '../core/validation/rule-sets.ts'
import { kindLabel, t } from '../i18n.ts'
import { format } from '../view/index.ts'
import { describeRemarks } from '../view/plausibility-view.ts'
import { describeDifferences } from '../view/recalculation-view.ts'
import { groupFindings, summarize } from '../view/validation-view.ts'

// The check of a document. Things that do not depend on each other:
//
// - The recalculation of the amounts of an invoice or an order, the viewer's own. It is done at once.
// - For an invoice, a look at identifiers and dates that can be judged on their own. Also at once.
// - The check against the XML schema and the published rules, where the viewer has rules for the
//   document. It starts when the tab is opened, because it needs a second or two and its own
//   download, which a visitor who only reads should not pay.
const props = defineProps<{
	xml: Document
	detection: Detection
	/** The file as it was opened: the schema check reads it on its own. */
	bytes: Uint8Array
	/** The document as an invoice or as an order, for the viewer's own checks. */
	invoice: Invoice | null
	order: Order | null
}>()

type State = { status: 'running' } | { status: 'failed' } | { status: 'done'; report: ValidationReport }

const state = shallowRef<State>({ status: 'running' })

// how many places of one rule are listed before the rest is summed up
const SHOWN_PLACES = 5

const hasRules = applicableRuleSets(props.detection).length > 0

const recalculation = props.invoice
	? recalculate(props.invoice, scopeOf(props.detection))
	: props.order
		? recalculate(props.order, scopeOfOrder(props.detection))
		: null
const currency = props.invoice?.currency ?? props.order?.currency ?? null
const differences = recalculation ? describeDifferences(recalculation.differences, currency, t, format) : []

// the day on the visitor's calendar, for the question whether an invoice is dated in the future
function today(): string {
	const now = new Date()
	const two = (value: number): string => String(value).padStart(2, '0')
	return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

const plausibility = props.invoice ? checkPlausibility(props.invoice, today()) : null
const remarks = plausibility ? describeRemarks(plausibility.remarks, t, format) : []

const report = computed(() => (state.value.status === 'done' ? state.value.report : null))
const groups = computed(() => (report.value ? groupFindings(report.value.findings) : []))
const counts = computed(() => summarize(report.value?.findings ?? []))
// the schemas the document breaks; an invoice of a ZUGFeRD profile can have two to meet
const brokenSchemas = computed(() => (report.value?.schemas ?? []).filter((schema) => schema.findings.length > 0))
const schemaFindings = computed(() => brokenSchemas.value.reduce((sum, schema) => sum + schema.findings.length, 0))
// a breach of the schema is an error like a broken rule
const errors = computed(() => counts.value.fatal + schemaFindings.value)
const clean = computed(() => groups.value.length === 0 && schemaFindings.value === 0)

onMounted(async () => {
	if (!hasRules) return
	try {
		const { checkDocument } = await import('../validation.ts')
		state.value = { status: 'done', report: await checkDocument(props.xml, props.detection, props.bytes) }
	} catch {
		state.value = { status: 'failed' }
	}
})
</script>

<template>
	<div class="validation">
		<section v-if="recalculation" class="recalculation">
			<h3 class="check-title">{{ t.recalcTitle }}</h3>
			<div
				class="check-summary"
				:class="{ 'check-clean': recalculation.checked > 0 && differences.length === 0, 'check-differs': differences.length > 0 }"
			>
				<p class="check-result">
					<template v-if="recalculation.checked === 0">{{ t.recalcNothing }}</template>
					<template v-else-if="differences.length === 0">{{ t.recalcClean(recalculation.checked) }}</template>
					<template v-else>{{ t.recalcDifferences(differences.length, recalculation.checked) }}</template>
				</p>
				<p class="check-scope">{{ t.recalcLead[recalculation.scope] }}</p>
			</div>
			<ul v-if="differences.length > 0" class="check-findings">
				<li v-for="(row, index) in differences" :key="index" class="finding finding-warning difference">
					<p class="finding-head">
						<span class="finding-severity">{{ row.label }}</span>
					</p>
					<dl class="difference-amounts">
						<div>
							<dt>{{ t.recalcStated }}</dt>
							<dd>{{ row.stated }}</dd>
						</div>
						<div>
							<dt>{{ t.recalcCalculated }}</dt>
							<dd>{{ row.calculated }}</dd>
						</div>
						<div>
							<dt>{{ t.recalcDifference }}</dt>
							<dd>{{ row.difference }}</dd>
						</div>
					</dl>
					<p class="sub">{{ row.from }}</p>
					<p v-if="row.note" class="finding-message">{{ row.note }}</p>
				</li>
			</ul>
		</section>

		<section v-if="plausibility && plausibility.checked > 0" class="plausibility">
			<h3 class="check-title">{{ t.plausTitle }}</h3>
			<div class="check-summary" :class="{ 'check-clean': remarks.length === 0, 'check-differs': remarks.length > 0 }">
				<p class="check-result">
					{{ remarks.length === 0 ? t.plausClean(plausibility.checked) : t.plausRemarks(remarks.length, plausibility.checked) }}
				</p>
				<p class="check-scope">{{ t.plausLead }}</p>
			</div>
			<ul v-if="remarks.length > 0" class="check-findings">
				<li v-for="(row, index) in remarks" :key="index" class="finding finding-warning remark">
					<p class="finding-head">
						<span class="finding-severity">{{ row.label }}</span>
					</p>
					<p class="finding-message">{{ row.text }}</p>
				</li>
			</ul>
		</section>

		<h3 v-if="recalculation" class="check-title">{{ t.checkRulesTitle }}</h3>

		<p v-if="!hasRules" class="notice">{{ t.checkNoRules(detection.profile ?? kindLabel(detection)) }}</p>

		<p v-else-if="state.status === 'running'" class="status" role="status">{{ t.checkRunning }}</p>

		<p v-else-if="state.status === 'failed'" class="notice notice-error" role="alert">{{ t.checkFailed }}</p>

		<template v-else-if="report">
			<div
				class="check-summary check-rules"
				:class="{ 'check-clean': clean, 'check-errors': errors > 0 }"
				role="status"
			>
				<p class="check-result">
					{{ clean ? t.checkClean : t.checkCounts(errors, counts.warning, counts.information) }}
				</p>
				<p class="check-scope">
					{{ t.checkAgainst }}
					<template v-for="schema in report.schemas" :key="schema.id">{{ t.checkSchema(schema.title) }}; </template>
					<template v-for="(set, index) in report.ruleSets" :key="set.id">
						<template v-if="index > 0">; </template>{{ t.checkRuleSet(set.title, set.version, set.checks) }}
					</template>.
				</p>
				<p v-if="report.levels" class="check-scope check-levels">
					{{ t.checkLevels(report.levels.product, report.levels.release, report.levels.scenario) }}
				</p>
			</div>

			<section v-for="schema in brokenSchemas" :key="schema.id" class="finding finding-fatal">
				<p class="finding-head">
					<span class="finding-severity">{{ t.severity.fatal }}</span>
					<span class="finding-id">{{ t.checkSchema(schema.title) }}</span>
				</p>
				<p class="finding-message">{{ t.checkSchemaBroken }}</p>
				<ul class="finding-places schema-findings">
					<li v-for="(finding, index) in schema.findings" :key="index">
						<span v-if="finding.line !== null" class="identifier">{{ t.checkLine(finding.line) }}</span>
						{{ finding.message }}
					</li>
				</ul>
			</section>

			<ul v-if="groups.length > 0" class="check-findings rule-findings">
				<li v-for="group in groups" :key="`${group.ruleSet} ${group.id || group.message}`" class="finding" :class="`finding-${group.severity}`">
					<p class="finding-head">
						<span class="finding-severity">{{ t.severity[group.severity] }}</span>
						<span v-if="group.id" class="finding-id">{{ group.id }}</span>
						<span v-if="group.publishedSeverity" class="finding-published">
							{{ t.checkPublishedAs(t.severity[group.publishedSeverity]) }}
						</span>
					</p>
					<p class="finding-message">{{ group.message }}</p>
					<ul class="finding-places">
						<li v-for="(place, index) in group.locations.slice(0, SHOWN_PLACES)" :key="index" class="identifier">
							{{ place }}
						</li>
						<li v-if="group.locations.length > SHOWN_PLACES" class="sub">
							{{ t.checkMorePlaces(group.locations.length - SHOWN_PLACES) }}
						</li>
					</ul>
				</li>
			</ul>

			<section v-if="report.unevaluated.length > 0" class="check-unevaluated">
				<p>{{ t.checkUnevaluated }}</p>
				<ul>
					<li v-for="(entry, index) in report.unevaluated" :key="index">
						<span class="finding-id">{{ entry.id }}</span>
						<span class="identifier">{{ entry.location }}</span>
					</li>
				</ul>
			</section>
		</template>

		<p class="check-scope check-disclaimer">{{ t.checkDisclaimer }}</p>
	</div>
</template>
