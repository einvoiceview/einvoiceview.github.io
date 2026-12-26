<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed } from 'vue'
import type { Detection } from '../../core/detect.ts'
import type { Despatch } from '../../core/despatch/index.ts'
import { kindLabel } from '../../i18n.ts'
import { despatchPresenter, invoiceTexts } from '../../view/index.ts'
import AttachmentList from './AttachmentList.vue'
import FieldList from './FieldList.vue'
import PartyBlock from './PartyBlock.vue'

// A despatch advice laid out as a document to read: who sends what to whom, in which shipment,
// and what is still outstanding.
const props = defineProps<{
	despatch: Despatch
	detection: Detection
}>()

const l = invoiceTexts.labels

const keyFacts = computed(() => despatchPresenter.keyFacts(props.despatch))
const details = computed(() => despatchPresenter.detailFields(props.despatch))
const rows = computed(() => despatchPresenter.rows(props.despatch))
</script>

<template>
	<article class="doc">
		<header class="doc-head">
			<div>
				<p class="doc-type">{{ kindLabel(detection) }}</p>
				<p class="doc-number">{{ despatch.number }}</p>
			</div>
			<FieldList class="doc-facts" :fields="keyFacts" />
		</header>

		<div class="doc-parties">
			<PartyBlock v-if="despatch.supplier" :title="l.despatchSupplier" :party="despatch.supplier" role="unnumbered" />
			<PartyBlock v-if="despatch.recipient" :title="l.deliveryName" :party="despatch.recipient" role="unnumbered" />
		</div>

		<section v-if="details.length > 0" class="doc-section">
			<h4>{{ l.despatchDetails }}</h4>
			<FieldList :fields="details" />
		</section>

		<section v-if="despatch.notes.length > 0" class="doc-section">
			<h4>{{ l.notes }}</h4>
			<p v-for="(note, index) in despatch.notes" :key="index" class="doc-note">{{ note.text }}</p>
		</section>

		<section v-if="rows.length > 0" class="doc-section">
			<h4>{{ l.lines }}</h4>
			<div class="table-scroll">
				<table class="doc-table">
					<thead>
						<tr>
							<th class="num">{{ l.linePosition }}</th>
							<th>{{ l.lineItem }}</th>
							<th class="num">{{ l.delivered }}</th>
							<th class="num">{{ l.outstanding }}</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="(row, index) in rows" :key="index">
							<td class="num">{{ row.id }}</td>
							<td class="line-item">
								<p class="line-name">{{ row.name }}</p>
								<p v-if="row.description" class="line-description">{{ row.description }}</p>
								<FieldList v-if="row.details.length > 0" class="fields-inline" :fields="row.details" />
							</td>
							<td class="num">{{ row.delivered }}</td>
							<td class="num">{{ row.outstanding }}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>

		<section v-if="despatch.seller || despatch.buyer" class="doc-section doc-parties">
			<PartyBlock v-if="despatch.seller" :title="l.seller" :party="despatch.seller" role="unnumbered" />
			<PartyBlock v-if="despatch.buyer" :title="l.buyer" :party="despatch.buyer" role="unnumbered" />
		</section>

		<AttachmentList :attachments="despatch.attachments" />
	</article>
</template>
