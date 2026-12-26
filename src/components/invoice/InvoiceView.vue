<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed, provide, ref } from 'vue'
import type { Detection } from '../../core/detect.ts'
import type { Attachment, Invoice } from '../../core/invoice/model.ts'
import { formatSize, kindLabel } from '../../i18n.ts'
import { decodeBase64, downloadBytes } from '../../view/download.ts'
import { format, invoiceTexts, presenter, showTermsKey } from '../../view/index.ts'
import FieldList from './FieldList.vue'
import PartyBlock from './PartyBlock.vue'
import TermBadge from './TermBadge.vue'

// An invoice or credit note laid out as a document to read. Everything shown comes out of the
// file through escaped text bindings; nothing from the file is ever put into the page as markup,
// and an address or link in it is shown as text, never as something to click.
const props = defineProps<{
	invoice: Invoice
	detection: Detection
}>()

const l = invoiceTexts.labels

const showTerms = ref(false)
provide(showTermsKey, showTerms)

const title = computed(() => presenter.typeLabel(props.invoice) ?? kindLabel(props.detection))
const keyFacts = computed(() => presenter.keyFacts(props.invoice))
const details = computed(() => presenter.detailFields(props.invoice))
const totals = computed(() => presenter.totalRows(props.invoice))
const paymentFields = computed(() => presenter.paymentFields(props.invoice))
const deliveryFields = computed(() => presenter.deliveryFields(props.invoice))

// base64 holds three bytes in four characters
function attachmentSize(attachment: Attachment): string {
	return attachment.content ? formatSize(Math.floor((attachment.content.length * 3) / 4)) : ''
}

function downloadAttachment(attachment: Attachment): void {
	const bytes = attachment.content ? decodeBase64(attachment.content) : null
	if (bytes) downloadBytes(attachment.fileName ?? attachment.reference ?? 'attachment', bytes)
}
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

		<section v-if="invoice.lines.length > 0" class="doc-section">
			<h4>{{ l.lines }}<TermBadge term="BG-25" /></h4>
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
						<tr v-for="(line, index) in invoice.lines" :key="index">
							<td class="num">{{ line.id }}</td>
							<td class="line-item">
								<p class="line-name">{{ line.name }}</p>
								<p v-if="line.description" class="line-description">
									{{ line.description }}<TermBadge term="BT-154" />
								</p>
								<FieldList
									v-if="presenter.lineDetailFields(line).length > 0"
									class="fields-inline"
									:fields="presenter.lineDetailFields(line)"
								/>
								<p v-for="(entry, position) in line.allowancesCharges" :key="position" class="line-adjustment">
									{{ presenter.allowanceChargeText(entry)
									}}<TermBadge :term="presenter.allowanceChargeTerm(entry, 'line')" />
								</p>
							</td>
							<td class="num">{{ line.quantity ? format.quantity(line.quantity) : '' }}</td>
							<td class="num">
								{{ line.netPrice ? format.amount(line.netPrice) : '' }}
								<span v-for="note in presenter.priceNotes(line)" :key="note" class="sub">{{ note }}</span>
							</td>
							<td class="num">{{ presenter.vatText(line.vatCategory, line.vatRate) }}</td>
							<td class="num">{{ line.netAmount ? format.amount(line.netAmount) : '' }}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>

		<section v-if="invoice.allowancesCharges.length > 0" class="doc-section">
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
						<tr v-for="(entry, index) in invoice.allowancesCharges" :key="index">
							<td>
								{{ entry.charge ? l.charge : l.allowance
								}}<TermBadge :term="presenter.allowanceChargeTerm(entry, 'document')" />
							</td>
							<td>{{ entry.reason ?? entry.reasonCode }}</td>
							<td class="num">{{ entry.baseAmount ? format.amount(entry.baseAmount) : '' }}</td>
							<td class="num">{{ entry.percentage ? format.percent(entry.percentage) : '' }}</td>
							<td class="num">{{ presenter.vatText(entry.vatCategory, entry.vatRate) }}</td>
							<td class="num">{{ entry.amount ? format.amount(entry.amount) : '' }}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>

		<section v-if="totals.length > 0 || invoice.vatBreakdown.length > 0" class="doc-section doc-sums">
			<div v-if="invoice.vatBreakdown.length > 0" class="doc-vat">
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
							<template v-for="(entry, index) in invoice.vatBreakdown" :key="index">
								<tr>
									<td>{{ presenter.vatCategory(entry.category) }}</td>
									<td class="num">{{ entry.rate ? format.percent(entry.rate) : '' }}</td>
									<td class="num">{{ entry.taxableAmount ? format.amount(entry.taxableAmount) : '' }}</td>
									<td class="num">{{ entry.taxAmount ? format.amount(entry.taxAmount) : '' }}</td>
								</tr>
								<tr v-if="entry.exemptionReason || entry.exemptionReasonCode" class="row-note">
									<td colspan="4">
										{{ l.vatExemption }}: {{ entry.exemptionReason ?? entry.exemptionReasonCode
										}}<TermBadge term="BT-120" />
									</td>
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
						<tr v-for="row in totals" :key="row.term" :class="{ 'total-final': row.final }">
							<th scope="row">{{ row.label }}<TermBadge :term="row.term" /></th>
							<td class="num">{{ row.value }}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>

		<section v-if="paymentFields.length > 0 || invoice.payee" class="doc-section">
			<h4>{{ l.payment }}<TermBadge term="BG-16" /></h4>
			<FieldList :fields="paymentFields" />
			<PartyBlock v-if="invoice.payee" :title="l.payee" :party="invoice.payee" role="payee" />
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

		<section v-if="invoice.attachments.length > 0" class="doc-section">
			<h4>{{ l.attachments }}<TermBadge term="BG-24" /></h4>
			<ul class="doc-list attachments">
				<li v-for="(attachment, index) in invoice.attachments" :key="index">
					<div>
						<p class="attachment-name">{{ attachment.fileName ?? attachment.reference }}</p>
						<p v-if="attachment.description" class="sub">{{ attachment.description }}</p>
						<p v-if="attachment.fileName && attachment.reference" class="sub">
							{{ l.attachmentReference }}: {{ attachment.reference }}
						</p>
						<p v-if="attachment.uri" class="sub identifier">{{ l.attachmentLocation }}: {{ attachment.uri }}</p>
					</div>
					<template v-if="attachment.content">
						<span class="sub">{{ attachmentSize(attachment) }}</span>
						<button type="button" class="button" @click="downloadAttachment(attachment)">{{ l.download }}</button>
					</template>
				</li>
			</ul>
		</section>
	</article>
</template>
