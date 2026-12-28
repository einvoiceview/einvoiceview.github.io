<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed, provide, ref } from 'vue'
import type { Detection } from '../../core/detect.ts'
import type { Invoice } from '../../core/invoice/model.ts'
import { kindLabel } from '../../i18n.ts'
import { format, invoiceTexts, presenter, showTermsKey } from '../../view/index.ts'
import AttachmentList from './AttachmentList.vue'
import FieldList from './FieldList.vue'
import LineTable from './LineTable.vue'
import PartyBlock from './PartyBlock.vue'
import PaymentCode from './PaymentCode.vue'
import SumTables from './SumTables.vue'
import TermBadge from './TermBadge.vue'

// An invoice or credit note laid out as a document to read. Everything shown comes out of the
// file through escaped text bindings; nothing from the file is ever put into the page as markup.
const props = defineProps<{
	invoice: Invoice
	detection: Detection
	/** The invoice is one of the viewer's samples, for which no payment code is shown. */
	sample: boolean
}>()

const l = invoiceTexts.labels

const showTerms = ref(false)
provide(showTermsKey, showTerms)

const title = computed(() => presenter.typeLabel(props.invoice) ?? kindLabel(props.detection))
const keyFacts = computed(() => presenter.keyFacts(props.invoice))
const details = computed(() => presenter.detailFields(props.invoice))
const lines = computed(() => presenter.lineRows(props.invoice))
const paymentFields = computed(() => presenter.paymentFields(props.invoice))
const deliveryFields = computed(() => presenter.deliveryFields(props.invoice))
</script>

<template>
	<article class="doc">
		<div class="doc-tools">
			<label class="check"><input v-model="showTerms" type="checkbox" /> {{ l.showTerms }}</label>
		</div>

		<header class="doc-head">
			<div>
				<p class="doc-type">{{ title }}<TermBadge term="BT-3" /></p>
				<p class="doc-number">{{ invoice.number }}<TermBadge term="BT-1" /></p>
			</div>
			<FieldList class="doc-facts" :fields="keyFacts" />
		</header>

		<div class="doc-parties">
			<PartyBlock v-if="invoice.seller" :title="l.seller" :party="invoice.seller" role="seller" />
			<PartyBlock v-if="invoice.buyer" :title="l.buyer" :party="invoice.buyer" role="buyer" />
		</div>

		<section v-if="details.length > 0" class="doc-section">
			<h4>{{ l.details }}</h4>
			<FieldList :fields="details" />
		</section>

		<section v-if="invoice.notes.length > 0" class="doc-section">
			<h4>{{ l.notes }}<TermBadge term="BG-1" /></h4>
			<p v-for="(note, index) in invoice.notes" :key="index" class="doc-note">
				<span v-if="showTerms && note.subject" class="term">{{ note.subject }}</span>
				{{ note.text }}
			</p>
		</section>

		<section v-if="lines.length > 0" class="doc-section">
			<h4>{{ l.lines }}<TermBadge term="BG-25" /></h4>
			<LineTable :rows="lines" />
		</section>

		<SumTables
			:allowances="presenter.allowanceRows(invoice)"
			:vat="presenter.vatRows(invoice)"
			:totals="presenter.totalRows(invoice)"
		/>

		<section v-if="paymentFields.length > 0 || invoice.payee" class="doc-section">
			<h4>{{ l.payment }}<TermBadge term="BG-16" /></h4>
			<FieldList :fields="paymentFields" />
			<PartyBlock v-if="invoice.payee" :title="l.payee" :party="invoice.payee" role="payee" />
			<PaymentCode :invoice="invoice" :sample="sample" />
		</section>

		<section v-if="deliveryFields.length > 0" class="doc-section">
			<h4>{{ l.delivery }}<TermBadge term="BG-13" /></h4>
			<FieldList :fields="deliveryFields" />
		</section>

		<section v-if="invoice.taxRepresentative" class="doc-section">
			<PartyBlock
				:title="l.taxRepresentative"
				:party="invoice.taxRepresentative"
				role="taxRepresentative"
			/>
		</section>

		<section v-if="invoice.precedingInvoices.length > 0" class="doc-section">
			<h4>{{ l.precedingInvoices }}<TermBadge term="BG-3" /></h4>
			<ul class="doc-list">
				<li v-for="(reference, index) in invoice.precedingInvoices" :key="index">
					{{ reference.number }}<template v-if="reference.date">, {{ format.date(reference.date) }}</template>
				</li>
			</ul>
		</section>

		<AttachmentList :attachments="invoice.attachments" />
	</article>
</template>
