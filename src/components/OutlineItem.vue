<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import type { OutlineNode } from '../core/outline.ts'
import { t } from '../i18n.ts'
import { outlineCommandKey } from './outline-command.ts'

// One element of the outline. An element that holds others can be folded; its children are only
// put on the page while it is open, which keeps a document with thousands of lines responsive.
const props = defineProps<{
	node: OutlineNode
	depth: number
	/** Elements above this depth start open. */
	openDepth: number
}>()

// A value longer than this is cut: an invoice can carry a whole PDF as base64 in one element.
const LONG_VALUE = 400
const LONG_VALUE_SHOWN = 120

const command = inject(outlineCommandKey, null)

// "collapse all" leaves the root open, or nothing would be left to see
const open = ref(command?.value ? command.value.open || props.depth === 0 : props.depth < props.openDepth)

watch(
	() => command?.value,
	(latest) => {
		if (latest) open.value = latest.open || props.depth === 0
	},
)

const long = computed(() => props.node.value.length > LONG_VALUE)
const shownValue = computed(() => (long.value ? props.node.value.slice(0, LONG_VALUE_SHOWN) : props.node.value))

function onToggle(event: Event): void {
	open.value = (event.currentTarget as HTMLDetailsElement).open
}
</script>

<template>
	<li class="outline-item">
		<details v-if="node.children.length > 0" :open="open" @toggle="onToggle">
			<summary>
				<span class="outline-label" :title="node.name">{{ node.label }}</span>
				<span v-if="node.value" class="outline-value">{{ shownValue }}</span>
				<span v-for="attribute in node.attributes" :key="attribute.name" class="outline-attribute">
					{{ attribute.name }}: {{ attribute.value }}
				</span>
			</summary>
			<ul v-if="open">
				<OutlineItem
					v-for="(child, index) in node.children"
					:key="index"
					:node="child"
					:depth="depth + 1"
					:open-depth="openDepth"
				/>
			</ul>
		</details>
		<div v-else class="outline-leaf">
			<span class="outline-label" :title="node.name">{{ node.label }}</span>
			<span class="outline-value">
				{{ shownValue }}
				<span v-if="long" class="omitted">({{ t.charactersOmitted(node.value.length - LONG_VALUE_SHOWN) }})</span>
			</span>
			<span v-for="attribute in node.attributes" :key="attribute.name" class="outline-attribute">
				{{ attribute.name }}: {{ attribute.value }}
			</span>
		</div>
	</li>
</template>
