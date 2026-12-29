<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import DetectionSummary from './components/DetectionSummary.vue'
import DropZone from './components/DropZone.vue'
import EntryList from './components/EntryList.vue'
import ValidationView from './components/ValidationView.vue'
import CatalogueView from './components/invoice/CatalogueView.vue'
import DespatchView from './components/invoice/DespatchView.vue'
import InvoiceView from './components/invoice/InvoiceView.vue'
import OrderView from './components/invoice/OrderView.vue'
import XmlOutline from './components/XmlOutline.vue'
import XmlSource from './components/XmlSource.vue'
import { useCheck } from './check.ts'
import { hasDocumentView, LoadError, loadFile, type LoadedEntry, type LoadedFile } from './core/load.ts'
import { t } from './i18n.ts'
import { loadPdfJs } from './pdfjs.ts'
import type { SampleId } from './samples/index.ts'
import { downloadBytes } from './view/download.ts'

type State =
	| { status: 'idle' }
	| { status: 'loading'; name: string }
	| { status: 'failed'; name: string; message: string }
	| { status: 'loaded'; file: LoadedFile; sample: boolean }

// Shallow: a loaded file holds parsed XML documents, which Vue must not wrap.
const state = shallowRef<State>({ status: 'idle' })
const selected = ref(0)
const view = ref<'document' | 'outline' | 'source' | 'check'>('outline')
const dragging = ref(false)

const file = computed(() => (state.value.status === 'loaded' ? state.value.file : null))
// one of the viewer's own sample invoices, opened with a button
const isSample = computed(() => state.value.status === 'loaded' && state.value.sample)
const entry = computed<LoadedEntry | null>(() => file.value?.entries[selected.value] ?? null)

// The check of the document that is shown. It starts by itself (check.ts).
const { check, start: startCheck } = useCheck(entry)

// The check is offered for every invoice, whose amounts the viewer recalculates, for an order that
// has amounts to recalculate, and for any document there are published rules for.
const checkable = computed(() => {
	const found = check.value
	if (!found) return false
	if (entry.value?.invoice || found.rules.status !== 'none') return true
	return !!entry.value?.order && (found.recalculation?.checked ?? 0) > 0
})

// The name of the check's tab says how many errors and warnings there are, once that is known.
const checkTab = computed(() => {
	const found = check.value
	if (!found) return { label: t.viewCheck, title: undefined }
	if (found.count !== null) return { label: t.viewCheckCount(found.count), title: t.viewCheckCountTitle(found.count) }
	return { label: found.rules.status === 'running' ? t.viewCheckRunning : t.viewCheck, title: undefined }
})

// Opening the tab starts the check of a file that was too large to be checked unasked.
function openCheck(): void {
	view.value = 'check'
	startCheck()
}

// What cannot be shown as a document is shown as text, up to this many characters.
const PLAIN_TEXT_LIMIT = 200_000

// Each opened file gets a number, so that a slow file cannot overwrite the one opened after it.
let run = 0

function describe(error: unknown): string {
	if (error instanceof LoadError) {
		if (error.reason === 'unsupported') return t.errorUnsupported
		if (error.reason === 'pdf-password') return t.errorPdfPassword
		return t.errorPdfInvalid
	}
	return t.errorUnexpected
}

// Opens what `read` gives as the bytes of a file with this name. Returns whether it is the file
// that is shown now: a file opened after it takes its place.
async function show(name: string, read: () => Promise<Uint8Array>, sample = false): Promise<boolean> {
	const current = ++run
	state.value = { status: 'loading', name }
	try {
		const loaded = await loadFile(name, await read(), loadPdfJs)
		if (current !== run) return false
		state.value = { status: 'loaded', file: loaded, sample }
		select(loaded.preferred)
		return true
	} catch (error) {
		if (current === run) state.value = { status: 'failed', name, message: describe(error) }
		return false
	}
}

async function open(input: File): Promise<void> {
	await show(input.name, async () => new Uint8Array(await input.arrayBuffer()))
}

// A sample invoice is opened like a file the visitor chose. The one with faults is shown with
// its check, which is what its button promises.
async function openSample(id: SampleId): Promise<void> {
	const shown = await show(t.samples[id].fileName, async () => (await import('./samples/index.ts')).loadSample(id), true)
	if (shown && id === 'faulty' && checkable.value) openCheck()
}

// A document that the viewer can lay out is shown that way first, any other as its outline.
function select(index: number): void {
	selected.value = index
	view.value = hasDocumentView(file.value?.entries[index]) ? 'document' : 'outline'
}

function download(target: LoadedEntry): void {
	downloadBytes(target.name, target.bytes)
}

// The document as the browser prints it: the style sheet leaves everything else off the paper.
function print(): void {
	window.print()
}

// A file can be dropped anywhere on the page. Without these handlers a drop beside the marked
// area would make the browser leave the viewer and open the file itself.
let dragDepth = 0

function carriesFiles(event: DragEvent): boolean {
	return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}

function onDragEnter(event: DragEvent): void {
	if (!carriesFiles(event)) return
	event.preventDefault()
	dragDepth++
	dragging.value = true
}

function onDragOver(event: DragEvent): void {
	if (!carriesFiles(event)) return
	event.preventDefault()
	if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

function onDragLeave(event: DragEvent): void {
	if (!carriesFiles(event)) return
	dragDepth = Math.max(0, dragDepth - 1)
	if (dragDepth === 0) dragging.value = false
}

function onDrop(event: DragEvent): void {
	if (!carriesFiles(event)) return
	event.preventDefault()
	dragDepth = 0
	dragging.value = false
	const dropped = event.dataTransfer?.files[0]
	if (dropped) void open(dropped)
}

onMounted(() => {
	window.addEventListener('dragenter', onDragEnter)
	window.addEventListener('dragover', onDragOver)
	window.addEventListener('dragleave', onDragLeave)
	window.addEventListener('drop', onDrop)
})

onBeforeUnmount(() => {
	window.removeEventListener('dragenter', onDragEnter)
	window.removeEventListener('dragover', onDragOver)
	window.removeEventListener('dragleave', onDragLeave)
	window.removeEventListener('drop', onDrop)
})
</script>

<template>
	<DropZone :compact="state.status === 'loaded'" :dragging="dragging" @file="open" @sample="openSample" />

	<p v-if="state.status === 'loading'" class="status" role="status">{{ state.name }}: {{ t.loading }}</p>

	<div v-else-if="state.status === 'failed'" class="notice notice-error" role="alert">
		<strong>{{ state.name }}</strong>
		<p>{{ state.message }}</p>
	</div>

	<section v-else-if="file" class="file" aria-live="polite">
		<h2 class="file-name">{{ file.name }}</h2>

		<p v-if="file.kind === 'pdf' && file.entries.length === 0" class="notice">{{ t.pdfNoAttachments }}</p>

		<EntryList
			v-if="file.kind === 'pdf' && file.entries.length > 0"
			:entries="file.entries"
			:selected="selected"
			@select="select"
			@download="download"
		/>

		<template v-if="entry">
			<p v-if="!entry.xml" class="notice">{{ t.notXml }}</p>

			<template v-else-if="entry.xml.document && entry.detection">
				<DetectionSummary :detection="entry.detection" />

				<div class="tabs" role="tablist">
					<button
						v-if="hasDocumentView(entry)"
						type="button"
						role="tab"
						class="tab"
						:aria-selected="view === 'document'"
						@click="view = 'document'"
					>
						{{ t.viewDocument }}
					</button>
					<button
						type="button"
						role="tab"
						class="tab"
						:aria-selected="view === 'outline'"
						@click="view = 'outline'"
					>
						{{ t.viewOutline }}
					</button>
					<button
						type="button"
						role="tab"
						class="tab"
						:aria-selected="view === 'source'"
						@click="view = 'source'"
					>
						{{ t.viewSource }}
					</button>
					<button
						v-if="checkable"
						type="button"
						role="tab"
						class="tab"
						:aria-selected="view === 'check'"
						:title="checkTab.title"
						@click="openCheck"
					>
						{{ checkTab.label }}
					</button>
				</div>

				<div v-if="view === 'document' && hasDocumentView(entry)" class="toolbar">
					<button type="button" class="button" @click="print">{{ t.print }}</button>
				</div>

				<InvoiceView
					v-if="view === 'document' && entry.invoice"
					:key="`document-${selected}`"
					:invoice="entry.invoice"
					:detection="entry.detection"
					:sample="isSample"
				/>
				<OrderView
					v-else-if="view === 'document' && entry.order"
					:key="`order-${selected}`"
					:order="entry.order"
					:detection="entry.detection"
				/>
				<DespatchView
					v-else-if="view === 'document' && entry.despatch"
					:key="`despatch-${selected}`"
					:despatch="entry.despatch"
					:detection="entry.detection"
				/>
				<CatalogueView
					v-else-if="view === 'document' && entry.catalogue"
					:key="`catalogue-${selected}`"
					:catalogue="entry.catalogue"
					:detection="entry.detection"
				/>
				<XmlOutline v-else-if="view === 'outline'" :key="`outline-${selected}`" :xml="entry.xml.document" />
				<ValidationView v-else-if="view === 'check' && check" :key="`check-${selected}`" :detection="entry.detection" :check="check" />
				<XmlSource v-else :key="`source-${selected}`" :xml="entry.xml.document" />
			</template>

			<template v-else>
				<div class="notice notice-error" role="alert">
					<p>{{ t.xmlMalformed }}</p>
					<p class="notice-detail">{{ entry.xml.error }}</p>
				</div>
				<pre class="source-code">{{ entry.xml.text.slice(0, PLAIN_TEXT_LIMIT) }}</pre>
			</template>
		</template>
	</section>
</template>
