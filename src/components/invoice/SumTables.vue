<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import type { AllowanceRow, TotalRow, VatRow } from '../../view/shared-fields.ts'
import { invoiceTexts } from '../../view/index.ts'
import TermBadge from './TermBadge.vue'

// What a document adds up to: the allowances and charges on the whole document, the VAT by
// category, and the totals. The same for an invoice and an order.
defineProps<{
	allowances: AllowanceRow[]
	vat: VatRow[]
	totals: TotalRow[]
}>()

const l = invoiceTexts.labels
</script>

<template>
	<section v-if="allowances.length > 0" class="doc-section">
		<h4>{{ l.allowancesCharges }}</h4>
		<div class="table-scroll">
			<table class="doc-table">
				<thead>
					<tr>
						<th>{{ l.allowanceChargeKind }}</th>
						<th>{{ l.reason }}</th>
						<th class="num">{{ l.baseAmount }}</th>
						<th class="num">{{ l.percentage }}</th>
						<th class="num">{{ l.lineVat }}</th>
						<th class="num">{{ l.amount }}</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="(row, index) in allowances" :key="index">
						<td>{{ row.kind }}<TermBadge :term="row.term" /></td>
						<td>{{ row.reason }}</td>
						<td class="num">{{ row.base }}</td>
						<td class="num">{{ row.percent }}</td>
						<td class="num">{{ row.vat }}</td>
						<td class="num">{{ row.amount }}</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>

	<section v-if="totals.length > 0 || vat.length > 0" class="doc-section doc-sums">
		<div v-if="vat.length > 0" class="doc-vat">
			<h4>{{ l.vatBreakdown }}<TermBadge term="BG-23" /></h4>
			<div class="table-scroll">
				<table class="doc-table">
					<thead>
						<tr>
							<th>{{ l.vatCategory }}<TermBadge term="BT-118" /></th>
							<th class="num">{{ l.vatRate }}<TermBadge term="BT-119" /></th>
							<th class="num">{{ l.vatTaxable }}<TermBadge term="BT-116" /></th>
							<th class="num">{{ l.vatAmount }}<TermBadge term="BT-117" /></th>
						</tr>
					</thead>
					<tbody>
						<template v-for="(row, index) in vat" :key="index">
							<tr>
								<td>{{ row.category }}</td>
								<td class="num">{{ row.rate }}</td>
								<td class="num">{{ row.taxable }}</td>
								<td class="num">{{ row.tax }}</td>
							</tr>
							<tr v-if="row.exemption" class="row-note">
								<td colspan="4">{{ l.vatExemption }}: {{ row.exemption }}<TermBadge term="BT-120" /></td>
							</tr>
						</template>
					</tbody>
				</table>
			</div>
		</div>
		<div v-if="totals.length > 0" class="doc-totals">
			<h4>{{ l.totals }}<TermBadge term="BG-22" /></h4>
			<table class="doc-table totals">
				<tbody>
					<tr v-for="(row, index) in totals" :key="index" :class="{ 'total-final': row.final }">
						<th scope="row">{{ row.label }}<TermBadge :term="row.term" /></th>
						<td class="num">{{ row.value }}</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>
</template>
