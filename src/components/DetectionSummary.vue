<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import type { Detection } from '../core/detect.ts'
import { kindLabel, t } from '../i18n.ts'

// What the document was recognized as, with the identifiers the recognition rests on.
defineProps<{ detection: Detection }>()
</script>

<template>
	<dl class="summary">
		<div>
			<dt>{{ t.fieldKind }}</dt>
			<dd class="summary-kind">{{ kindLabel(detection) }}</dd>
		</div>
		<div v-if="detection.profile">
			<dt>{{ t.fieldProfile }}</dt>
			<dd>{{ detection.profile }}</dd>
		</div>
		<div>
			<dt>{{ t.fieldSyntax }}</dt>
			<dd>{{ t.syntax[detection.syntax] }}</dd>
		</div>
		<div v-if="detection.typeCode">
			<dt>{{ t.fieldTypeCode }}</dt>
			<dd>{{ detection.typeCode }}</dd>
		</div>
		<div v-if="detection.specification" class="summary-wide">
			<dt>{{ t.fieldSpecification }}</dt>
			<dd class="identifier">{{ detection.specification }}</dd>
		</div>
		<div v-if="detection.process" class="summary-wide">
			<dt>{{ t.fieldProcess }}</dt>
			<dd class="identifier">{{ detection.process }}</dd>
		</div>
		<div class="summary-wide">
			<dt>{{ t.fieldRoot }}</dt>
			<dd class="identifier">
				{{ detection.rootName }}<template v-if="detection.rootNamespace"> ({{ detection.rootNamespace }})</template>
			</dd>
		</div>
	</dl>
</template>
