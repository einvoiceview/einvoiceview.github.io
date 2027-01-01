<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed } from 'vue'
import type { Check } from '../check.ts'
import type { Detection } from '../core/detect.ts'
import { kindLabel, t } from '../i18n.ts'
import { groupFindings, summarize } from '../view/validation-view.ts'

// The check of a document, as the page has worked it out (check.ts). Things that do not depend
// on each other:
//
// - The recalculation of the amounts of an invoice or an order, the viewer's own.
// - For an invoice, a look at identifiers and dates that can be judged on their own.
// - The check against the XML schema and the published rules, where the viewer has rules for the
//   document. It starts when the document is opened and may still run when this is shown.
const props = defineProps<{
	detection: Detection
	check: Check
}>()

// how many places of one rule are listed before the rest is summed up
const SHOWN_PLACES = 5

const recalculation = computed(() => props.check.recalculation)
const differences = computed(() => props.check.differences)
const plausibility = computed(() => props.check.plausibility)
const remarks = computed(() => props.check.remarks)
const rules = computed(() => props.check.rules)

const report = computed(() => (rules.value.status === 'done' ? rules.value.report : null))
const groups = computed(() => (report.value ? groupFindings(report.value.findings) : []))
const counts = computed(() => summarize(report.value?.findings ?? []))
// the schemas the document breaks; an invoice of a ZUGFeRD profile can have two to meet
const brokenSchemas = computed(() => (report.value?.schemas ?? []).filter((schema) => schema.findings.length > 0))
const schemaFindings = computed(() => brokenSchemas.value.reduce((sum, schema) => sum + schema.findings.length, 0))
// a breach of the schema is an error like a broken rule
const errors = computed(() => counts.value.fatal + schemaFindings.value)
const clean = computed(() => groups.value.length === 0 && schemaFindings.value === 0)
// the rules whose number leads to a page of their publisher, for the line that says so
const links = computed(() => groups.value.flatMap((group) => (group.link ? [group.link] : [])))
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

		<p v-if="rules.status === 'none'" class="notice">{{ t.checkNoRules(detection.profile ?? kindLabel(detection)) }}</p>

		<p v-else-if="rules.status === 'running' || rules.status === 'waiting'" class="status" role="status">{{ t.checkRunning }}</p>

		<p v-else-if="rules.status === 'failed'" class="notice notice-error" role="alert">{{ t.checkFailed }}</p>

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
						<template v-if="index > 0">; </template
						><a :href="set.documentation" target="_blank" rel="noopener noreferrer" :title="t.checkRuleSetLink">{{
							t.checkRuleSet(set.title, set.version, set.checks)
						}}</a>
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
						<a
							v-if="group.id && group.link"
							class="finding-id"
							:href="group.link.url"
							target="_blank"
							rel="noopener noreferrer"
							:title="t.checkRuleLink(group.link.publisher, group.link.forUbl)"
							>{{ group.id }}</a
						>
						<span v-else-if="group.id" class="finding-id">{{ group.id }}</span>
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
			<p v-if="links.length > 0" class="check-scope check-links">
				{{ t.checkLinksNote(links[0]!.publisher, links.some((link) => link.forUbl)) }}
			</p>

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
