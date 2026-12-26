<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed, provide, ref } from 'vue'
import { buildOutline, countNodes } from '../core/outline.ts'
import { t } from '../i18n.ts'
import OutlineItem from './OutlineItem.vue'
import { outlineCommandKey, type OutlineCommand } from './outline-command.ts'

// The document as a tree of labelled values. Works for any XML, known type or not.
const props = defineProps<{ xml: Document }>()

const root = computed(() => buildOutline(props.xml))

// A document of ordinary size is shown fully open: the reader came to see what is in it. A very
// large one starts folded below its third level, so that the page stays quick.
const FULLY_OPEN_LIMIT = 2000
const FOLDED_DEPTH = 3
const openDepth = computed(() => (countNodes(root.value) <= FULLY_OPEN_LIMIT ? Infinity : FOLDED_DEPTH))

const command = ref<OutlineCommand | null>(null)
provide(outlineCommandKey, command)

let serial = 0

function setAll(open: boolean): void {
	command.value = { open, serial: ++serial }
}
</script>

<template>
	<div class="outline">
		<div class="toolbar">
			<button type="button" class="button" @click="setAll(true)">{{ t.expandAll }}</button>
			<button type="button" class="button" @click="setAll(false)">{{ t.collapseAll }}</button>
		</div>
		<ul class="outline-tree">
			<OutlineItem :node="root" :depth="0" :open-depth="openDepth" />
		</ul>
	</div>
</template>
