<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed } from 'vue'
import type { Catalogue } from '../../core/catalogue/index.ts'
import type { Detection } from '../../core/detect.ts'
import { kindLabel } from '../../i18n.ts'
import { cataloguePresenter, invoiceTexts } from '../../view/index.ts'
import FieldList from './FieldList.vue'
import PartyBlock from './PartyBlock.vue'

// A catalogue laid out as a document to read: who offers which items at which price.
const props = defineProps<{
	catalogue: Catalogue
	detection: Detection
}>()

const l = invoiceTexts.labels

// A catalogue can hold thousands of items. More than this are not put on the page at once;
// the outline holds the rest.
const MAX_LINES = 300

const keyFacts = computed(() => cataloguePresenter.keyFacts(props.catalogue))
const details = computed(() => cataloguePresenter.detailFields(props.catalogue))
const rows = computed(() => cataloguePresenter.rows(props.catalogue, MAX_LINES))
</script>

<template>
	<article class="doc">
		<header class="doc-head">
			<div>
				<p class="doc-type">{{ kindLabel(detection) }}</p>
				<p class="doc-number">{{ catalogue.name ?? catalogue.number }}</p>
				<p v-if="catalogue.name && catalogue.number" class="doc-type">{{ catalogue.number }}</p>
			</div>
			<FieldList class="doc-facts" :fields="keyFacts" />
		</header>

		<div class="doc-parties">
			<PartyBlock v-if="catalogue.provider" :title="l.provider" :party="catalogue.provider" role="unnumbered" />
			<PartyBlock v-if="catalogue.receiver" :title="l.deliveryName" :party="catalogue.receiver" role="unnumbered" />
		</div>

		<section v-if="details.length > 0" class="doc-section">
			<h4>{{ l.catalogueDetails }}</h4>
			<FieldList :fields="details" />
		</section>

		<section v-if="rows.length > 0" class="doc-section">
			<h4>{{ l.lines }}</h4>
			<div class="table-scroll">
				<table class="doc-table">
					<thead>
						<tr>
							<th class="num">{{ l.linePosition }}</th>
							<th>{{ l.lineItem }}</th>
							<th class="num">{{ l.orderUnit }}</th>
							<th class="num">{{ l.price }}</th>
							<th class="num">{{ l.lineVat }}</th>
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
							<td class="num">{{ row.unit }}</td>
							<td class="num">
								{{ row.price }}
								<span v-if="row.priceNote" class="sub">{{ row.priceNote }}</span>
							</td>
							<td class="num">{{ row.vat }}</td>
						</tr>
					</tbody>
				</table>
			</div>
			<p v-if="catalogue.lines.length > MAX_LINES" class="notice">
				{{ invoiceTexts.linesShortened(MAX_LINES, catalogue.lines.length) }}
			</p>
		</section>

		<section v-if="catalogue.seller || catalogue.customer" class="doc-section doc-parties">
			<PartyBlock v-if="catalogue.seller" :title="l.seller" :party="catalogue.seller" role="unnumbered" />
			<PartyBlock v-if="catalogue.customer" :title="l.customer" :party="catalogue.customer" role="unnumbered" />
		</section>
	</article>
</template>
