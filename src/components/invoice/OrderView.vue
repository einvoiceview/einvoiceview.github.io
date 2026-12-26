<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed } from 'vue'
import type { Detection } from '../../core/detect.ts'
import type { Order } from '../../core/order/model.ts'
import { kindLabel } from '../../i18n.ts'
import { invoiceTexts, orderPresenter } from '../../view/index.ts'
import AttachmentList from './AttachmentList.vue'
import FieldList from './FieldList.vue'
import LineTable from './LineTable.vue'
import PartyBlock from './PartyBlock.vue'
import SumTables from './SumTables.vue'

// An order laid out as a document to read: the UBL order that shop and ERP systems embed in their
// quotation and order PDFs, and Order-X. Built from the same parts as the invoice view. It shows
// no term numbers, because EN 16931 describes invoices only.
const props = defineProps<{
	order: Order
	detection: Detection
}>()

const l = invoiceTexts.labels

const title = computed(() => orderPresenter.typeLabel(props.order) ?? kindLabel(props.detection))
const keyFacts = computed(() => orderPresenter.keyFacts(props.order))
const details = computed(() => orderPresenter.detailFields(props.order))
const lines = computed(() => orderPresenter.lineRows(props.order))
const deliveryFields = computed(() => orderPresenter.deliveryFields(props.order))
const termsFields = computed(() => orderPresenter.termsFields(props.order))
</script>

<template>
	<article class="doc">
		<header class="doc-head">
			<div>
				<p class="doc-type">{{ title }}</p>
				<p class="doc-number">{{ order.number }}</p>
			</div>
			<FieldList class="doc-facts" :fields="keyFacts" />
		</header>

		<div class="doc-parties">
			<PartyBlock v-if="order.seller" :title="l.seller" :party="order.seller" role="unnumbered" />
			<PartyBlock v-if="order.buyer" :title="l.buyer" :party="order.buyer" role="unnumbered" />
		</div>

		<section v-if="details.length > 0" class="doc-section">
			<h4>{{ l.orderDetails }}</h4>
			<FieldList :fields="details" />
		</section>

		<section v-if="order.notes.length > 0" class="doc-section">
			<h4>{{ l.notes }}</h4>
			<p v-for="(note, index) in order.notes" :key="index" class="doc-note">{{ note.text }}</p>
		</section>

		<section v-if="lines.length > 0" class="doc-section">
			<h4>{{ l.lines }}</h4>
			<LineTable :rows="lines" />
		</section>

		<SumTables
			:allowances="orderPresenter.allowanceRows(order)"
			:vat="orderPresenter.vatRows(order)"
			:totals="orderPresenter.totalRows(order)"
		/>

		<section v-if="termsFields.length > 0" class="doc-section">
			<h4>{{ l.payment }}</h4>
			<FieldList :fields="termsFields" />
		</section>

		<section v-if="deliveryFields.length > 0" class="doc-section">
			<h4>{{ l.delivery }}</h4>
			<FieldList :fields="deliveryFields" />
		</section>

		<section v-if="order.originator || order.invoicee" class="doc-section doc-parties">
			<PartyBlock v-if="order.originator" :title="l.originator" :party="order.originator" role="unnumbered" />
			<PartyBlock v-if="order.invoicee" :title="l.invoicee" :party="order.invoicee" role="unnumbered" />
		</section>

		<AttachmentList :attachments="order.attachments" />
	</article>
</template>
