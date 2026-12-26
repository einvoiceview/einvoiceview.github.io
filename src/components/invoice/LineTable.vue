<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import type { LineRow } from '../../view/shared-fields.ts'
import { invoiceTexts } from '../../view/index.ts'
import FieldList from './FieldList.vue'
import TermBadge from './TermBadge.vue'

// The lines of an invoice or an order. The term numbers in the head are those of an invoice;
// they only ever show inside an invoice view, where they can be switched on.
defineProps<{ rows: LineRow[] }>()

const l = invoiceTexts.labels
</script>

<template>
	<div class="table-scroll">
		<table class="doc-table">
			<thead>
				<tr>
					<th class="num">{{ l.linePosition }}<TermBadge term="BT-126" /></th>
					<th>{{ l.lineItem }}<TermBadge term="BT-153" /></th>
					<th class="num">{{ l.lineQuantity }}<TermBadge term="BT-129" /></th>
					<th class="num">{{ l.linePrice }}<TermBadge term="BT-146" /></th>
					<th class="num">{{ l.lineVat }}<TermBadge term="BT-152" /></th>
					<th class="num">{{ l.lineAmount }}<TermBadge term="BT-131" /></th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="(row, index) in rows" :key="index">
					<td class="num">{{ row.id }}</td>
					<td class="line-item">
						<p class="line-name">{{ row.name }}</p>
						<p v-if="row.description" class="line-description">
							{{ row.description }}<TermBadge term="BT-154" />
						</p>
						<FieldList v-if="row.details.length > 0" class="fields-inline" :fields="row.details" />
						<p v-for="(entry, position) in row.adjustments" :key="position" class="line-adjustment">
							{{ entry.text }}<TermBadge :term="entry.term" />
						</p>
					</td>
					<td class="num">{{ row.quantity }}</td>
					<td class="num">
						{{ row.price }}
						<span v-for="note in row.priceNotes" :key="note" class="sub">{{ note }}</span>
					</td>
					<td class="num">{{ row.vat }}</td>
					<td class="num">{{ row.amount }}</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>
