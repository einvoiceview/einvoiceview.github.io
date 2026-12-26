// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PdfJs } from './core/pdf.ts'

let loading: Promise<PdfJs> | undefined

/** Loads pdf.js on first use. It is large, and a visitor with an XML file never needs it. */
export function loadPdfJs(): Promise<PdfJs> {
	loading ??= import('pdfjs-dist').then((pdfjs) => {
		pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
		return pdfjs
	})
	// a failed download must not stick: the next file tries again
	loading.catch(() => {
		loading = undefined
	})
	return loading
}
