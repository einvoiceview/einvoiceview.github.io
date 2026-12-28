<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { onMounted, shallowRef } from 'vue'
import type { Invoice } from '../../core/invoice/model.ts'
import { paymentCodeContent, paymentCodeMatrix, paymentOf, type CodeMatrix } from '../../core/payment-code.ts'
import { format, invoiceTexts } from '../../view/index.ts'
import type { Field } from '../../view/invoice-fields.ts'
import FieldList from './FieldList.vue'

// The QR code with which a banking app prepares the credit transfer for an invoice, beside the
// details it holds, so that the reader can compare them with what the app shows.
//
// It appears only where the invoice gives all a transfer needs (core/payment-code.ts). The
// viewer's own sample invoices never get one: a code on a public page that pays an invented
// invoice into whatever account its IBAN happens to be would be a trap.
const props = defineProps<{
	invoice: Invoice
	/** The invoice is one of the viewer's samples. */
	sample: boolean
}>()

const texts = invoiceTexts.paymentCode
const payment = paymentOf(props.invoice)

const fields: Field[] = payment
	? [
			{ label: texts.name, term: '', value: payment.name },
			// in groups of four, as an IBAN is read out
			{ label: texts.iban, term: '', value: payment.iban.replace(/(.{4})(?=.)/g, '$1 ') },
			...(payment.bic ? [{ label: texts.bic, term: '', value: payment.bic }] : []),
			{ label: texts.amount, term: '', value: format.amount({ value: payment.amount, currency: 'EUR' }) },
			{ label: texts.reference, term: '', value: payment.remittance },
		]
	: []

const matrix = shallowRef<CodeMatrix | null>(null)
const path = shallowRef('')

onMounted(async () => {
	if (!payment || props.sample) return
	try {
		const code = await paymentCodeMatrix(paymentCodeContent(payment))
		// one square per dark module
		path.value = code.modules.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x},${y}h1v1h-1z` : ''))).join('')
		matrix.value = code
	} catch {
		// without the code the invoice is still all there
		matrix.value = null
	}
})
</script>

<template>
	<p v-if="payment && sample" class="pay-code-sample sub">{{ texts.sample }}</p>
	<div v-else-if="payment && matrix" class="pay-code">
		<!-- dark on light whatever the colours of the page: a scanner needs the contrast -->
		<svg :viewBox="`0 0 ${matrix.size} ${matrix.size}`" role="img" :aria-label="texts.label" shape-rendering="crispEdges">
			<rect :width="matrix.size" :height="matrix.size" fill="#fff" />
			<path :d="path" fill="#000" />
		</svg>
		<div class="pay-code-text">
			<h5>{{ texts.title }}</h5>
			<p>{{ texts.lead }}</p>
			<FieldList :fields="fields" />
		</div>
	</div>
</template>
