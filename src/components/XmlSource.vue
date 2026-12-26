<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed } from 'vue'
import { formatXml } from '../core/format.ts'
import { t } from '../i18n.ts'

// The XML itself, laid out one element per line. The indentation is real spaces, so that a
// selection copied out of the view is still formatted.
const props = defineProps<{ xml: Document }>()

// More lines than this are not put on the page at once.
const MAX_LINES = 5000

const lines = computed(() => formatXml(props.xml))
const shown = computed(() => lines.value.slice(0, MAX_LINES))
</script>

<template>
	<div class="source">
		<pre class="source-code"><code><template v-for="(line, index) in shown" :key="index">{{ '  '.repeat(line.indent) }}<span v-for="(token, position) in line.tokens" :key="position" :class="`tok-${token.kind}`">{{ token.kind === 'omitted' ? ` (${t.charactersOmitted(Number(token.text))})` : token.text }}</span>{{ '\n' }}</template></code></pre>
		<p v-if="lines.length > MAX_LINES" class="notice">{{ t.sourceShortened(MAX_LINES, lines.length) }}</p>
	</div>
</template>
