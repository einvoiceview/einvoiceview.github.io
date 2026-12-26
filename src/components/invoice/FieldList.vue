<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import type { Field } from '../../view/invoice-fields.ts'
import TermBadge from './TermBadge.vue'

// A list of named values.
defineProps<{ fields: Field[] }>()
</script>

<template>
	<dl class="fields">
		<div v-for="(field, index) in fields" :key="index" class="field">
			<dt>{{ field.label }}<TermBadge :term="field.term" /></dt>
			<dd>{{ field.value }}</dd>
		</div>
	</dl>
</template>
