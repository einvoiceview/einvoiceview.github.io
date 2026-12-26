<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import type { Detection } from '../core/detect.ts'
import type { ValidationReport } from '../core/validation/index.ts'
import { t } from '../i18n.ts'
import { groupFindings, summarize } from '../view/validation-view.ts'

// The check of an invoice against the published rules. It starts when the tab is opened, because
// it needs a second or two and its own download, which a visitor who only reads should not pay.
const props = defineProps<{
	xml: Document
	detection: Detection
}>()

type State = { status: 'running' } | { status: 'failed' } | { status: 'done'; report: ValidationReport }

const state = shallowRef<State>({ status: 'running' })

// how many places of one rule are listed before the rest is summed up
const SHOWN_PLACES = 5

const report = computed(() => (state.value.status === 'done' ? state.value.report : null))
const groups = computed(() => (report.value ? groupFindings(report.value.findings) : []))
const counts = computed(() => summarize(report.value?.findings ?? []))

onMounted(async () => {
	try {
		const { checkDocument } = await import('../validation.ts')
		state.value = { status: 'done', report: await checkDocument(props.xml, props.detection) }
	} catch {
		state.value = { status: 'failed' }
	}
})
</script>

<template>
	<div class="validation">
		<p v-if="state.status === 'running'" class="status" role="status">{{ t.checkRunning }}</p>

		<p v-else-if="state.status === 'failed'" class="notice notice-error" role="alert">{{ t.checkFailed }}</p>

		<template v-else-if="report">
			<div
				class="check-summary"
				:class="{ 'check-clean': groups.length === 0, 'check-errors': counts.fatal > 0 }"
				role="status"
			>
				<p class="check-result">
					{{ groups.length === 0 ? t.checkClean : t.checkCounts(counts.fatal, counts.warning, counts.information) }}
				</p>
				<p class="check-scope">
					{{ t.checkAgainst }}
					<template v-for="(set, index) in report.ruleSets" :key="set.id">
						<template v-if="index > 0">; </template>{{ t.checkRuleSet(set.title, set.version, set.checks) }}
					</template>.
				</p>
				<p class="check-scope">{{ t.checkSchemaNote }}</p>
			</div>

			<ul v-if="groups.length > 0" class="check-findings">
				<li v-for="group in groups" :key="`${group.ruleSet} ${group.id}`" class="finding" :class="`finding-${group.severity}`">
					<p class="finding-head">
						<span class="finding-severity">{{ t.severity[group.severity] }}</span>
						<span class="finding-id">{{ group.id }}</span>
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
	</div>
</template>
