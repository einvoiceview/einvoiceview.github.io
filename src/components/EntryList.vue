<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import type { LoadedEntry } from '../core/load.ts'
import { describeEntry, formatSize, t } from '../i18n.ts'

// Every file embedded in the PDF, whatever it is called and whatever it holds.
defineProps<{
	entries: LoadedEntry[]
	selected: number
}>()

const emit = defineEmits<{
	select: [index: number]
	download: [entry: LoadedEntry]
}>()
</script>

<template>
	<section class="entries">
		<h3>{{ t.embeddedFiles }}</h3>
		<ul>
			<li v-for="(entry, index) in entries" :key="index" class="entry" :class="{ 'entry-current': index === selected }">
				<button
					type="button"
					class="entry-select"
					:aria-current="index === selected ? 'true' : undefined"
					@click="emit('select', index)"
				>
					<span class="entry-name">{{ entry.name }}</span>
					<span class="entry-type">{{ describeEntry(entry) }}</span>
					<span v-if="entry.description" class="entry-description">{{ entry.description }}</span>
				</button>
				<span class="entry-size">{{ formatSize(entry.bytes.length) }}</span>
				<button type="button" class="button" @click="emit('download', entry)">{{ t.download }}</button>
			</li>
		</ul>
	</section>
</template>
