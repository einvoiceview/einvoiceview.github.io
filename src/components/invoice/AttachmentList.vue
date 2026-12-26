<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import type { Attachment } from '../../core/invoice/model.ts'
import { formatSize } from '../../i18n.ts'
import { decodeBase64, downloadBytes } from '../../view/download.ts'
import { invoiceTexts } from '../../view/index.ts'
import TermBadge from './TermBadge.vue'

// The documents a file refers to or carries inside itself. An address out of the file is shown
// as text and never as a link: the viewer does not send its reader anywhere.
defineProps<{ attachments: Attachment[] }>()

const l = invoiceTexts.labels

// base64 holds three bytes in four characters
function size(attachment: Attachment): string {
	return attachment.content ? formatSize(Math.floor((attachment.content.length * 3) / 4)) : ''
}

function download(attachment: Attachment): void {
	const bytes = attachment.content ? decodeBase64(attachment.content) : null
	if (bytes) downloadBytes(attachment.fileName ?? attachment.reference ?? 'attachment', bytes)
}
</script>

<template>
	<section v-if="attachments.length > 0" class="doc-section">
		<h4>{{ l.attachments }}<TermBadge term="BG-24" /></h4>
		<ul class="doc-list attachments">
			<li v-for="(attachment, index) in attachments" :key="index">
				<div>
					<p class="attachment-name">{{ attachment.fileName ?? attachment.reference }}</p>
					<p v-if="attachment.description" class="sub">{{ attachment.description }}</p>
					<p v-if="attachment.fileName && attachment.reference" class="sub">
						{{ l.attachmentReference }}: {{ attachment.reference }}
					</p>
					<p v-if="attachment.uri" class="sub identifier">{{ l.attachmentLocation }}: {{ attachment.uri }}</p>
				</div>
				<template v-if="attachment.content">
					<span class="sub">{{ size(attachment) }}</span>
					<button type="button" class="button" @click="download(attachment)">{{ l.download }}</button>
				</template>
			</li>
		</ul>
	</section>
</template>
