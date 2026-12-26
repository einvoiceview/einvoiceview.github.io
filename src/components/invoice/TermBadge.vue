<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { inject, ref } from 'vue'
import { showTermsKey } from '../../view/index.ts'

// The number of a business term of EN 16931 beside a field name. Shown only on request: most
// readers want the invoice, a few need to know which field of the standard a value is.
defineProps<{ term: string }>()

const show = inject(showTermsKey, ref(false))
</script>

<template>
	<span v-if="show && term" class="term">{{ term }}</span>
</template>
