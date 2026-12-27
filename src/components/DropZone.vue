<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { ref } from 'vue'
import { t } from '../i18n.ts'
import type { SampleId } from '../samples/index.ts'

defineProps<{
	/** Once a file is open the area shrinks to a single row. */
	compact: boolean
	/** A file is being dragged over the page. */
	dragging: boolean
}>()

const emit = defineEmits<{ file: [file: File]; sample: [id: SampleId] }>()

// for a visitor without a file at hand: the invented invoices of src/samples
const samples: SampleId[] = ['xrechnung', 'zugferd', 'faulty']

const input = ref<HTMLInputElement | null>(null)

function onChange(): void {
	const chosen = input.value?.files?.[0]
	if (chosen) emit('file', chosen)
	// the same file can be chosen again
	if (input.value) input.value.value = ''
}
</script>

<template>
	<div class="drop" :class="{ 'drop-compact': compact, 'drop-active': dragging }">
		<p v-if="!compact" class="drop-title">{{ t.dropTitle }}</p>
		<button type="button" class="button button-primary" @click="input?.click()">
			{{ compact ? t.dropAgain : t.dropChoose }}
		</button>
		<input
			ref="input"
			class="visually-hidden"
			type="file"
			tabindex="-1"
			accept=".pdf,.xml,application/pdf,application/xml,text/xml"
			:aria-label="t.dropChoose"
			@change="onChange"
		/>
		<p class="drop-privacy">{{ t.dropPrivacy }}</p>
		<p v-if="!compact" class="drop-samples">
			<span>{{ t.sampleLead }}</span>
			<button v-for="id in samples" :key="id" type="button" class="button" @click="emit('sample', id)">
				{{ t.samples[id].label }}
			</button>
		</p>
	</div>
</template>
