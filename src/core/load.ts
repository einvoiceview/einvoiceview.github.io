// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { contentKind } from './bytes.ts'
import { detect, type Detection } from './detect.ts'
import { parseInvoice, type Invoice } from './invoice/index.ts'
import { parseCatalogue, type Catalogue } from './catalogue/index.ts'
import { parseDespatch, type Despatch } from './despatch/index.ts'
import { parseOrder, type Order } from './order/index.ts'
import { PdfReadError, readPdfAttachments, type PdfJs } from './pdf.ts'
import { parseXml, type ParsedXml } from './xml.ts'

export interface LoadedEntry {
	name: string
	description: string
	bytes: Uint8Array
	/** Null when the entry is not XML at all. */
	xml: ParsedXml | null
	/** Null when the entry is not XML or is not well-formed. */
	detection: Detection | null
	/** The document read as an invoice. Null for every other kind of document. */
	invoice: Invoice | null
	/** The document read as an order. Null for every other kind of document. */
	order: Order | null
	/** The document read as a despatch advice. Null for every other kind of document. */
	despatch: Despatch | null
	/** The document read as a catalogue. Null for every other kind of document. */
	catalogue: Catalogue | null
}

/** Whether the entry is a document that the viewer can lay out to read. */
export function hasDocumentView(entry: LoadedEntry | null | undefined): boolean {
	return !!entry && (entry.invoice !== null || entry.order !== null || entry.despatch !== null || entry.catalogue !== null)
}

export interface LoadedFile {
	name: string
	kind: 'pdf' | 'xml'
	/** The XML file itself, or every file embedded in the PDF. */
	entries: LoadedEntry[]
	/** Index of the entry to show first. */
	preferred: number
}

export type LoadFailure = 'unsupported' | 'pdf-password' | 'pdf-invalid'

export class LoadError extends Error {
	reason: LoadFailure

	constructor(reason: LoadFailure) {
		super(`File could not be loaded: ${reason}`)
		this.name = 'LoadError'
		this.reason = reason
	}
}

function toEntry(name: string, description: string, bytes: Uint8Array): LoadedEntry {
	if (contentKind(bytes) !== 'xml') {
		return { name, description, bytes, xml: null, detection: null, invoice: null, order: null, despatch: null, catalogue: null }
	}
	const xml = parseXml(bytes)
	const detection = xml.document ? detect(xml.document) : null
	const invoice = xml.document && detection ? parseInvoice(xml.document, detection) : null
	const order = xml.document && detection ? parseOrder(xml.document, detection) : null
	const despatch = xml.document && detection ? parseDespatch(xml.document, detection) : null
	const catalogue = xml.document && detection ? parseCatalogue(xml.document, detection) : null
	return { name, description, bytes, xml, detection, invoice, order, despatch, catalogue }
}

// The first document of a known type, else the first XML file, else the first file.
function preferredEntry(entries: LoadedEntry[]): number {
	const recognized = entries.findIndex((entry) => entry.detection !== null && entry.detection.kind !== 'unknown')
	if (recognized >= 0) return recognized
	const xml = entries.findIndex((entry) => entry.xml !== null)
	return xml >= 0 ? xml : 0
}

/**
 * Reads a dropped file. pdf.js is asked for only when the file is a PDF, so that a visitor with an
 * XML file never loads it.
 */
export async function loadFile(name: string, bytes: Uint8Array, getPdfJs: () => Promise<PdfJs>): Promise<LoadedFile> {
	const kind = contentKind(bytes)
	if (kind === 'xml') {
		return { name, kind, entries: [toEntry(name, '', bytes)], preferred: 0 }
	}
	if (kind !== 'pdf') {
		throw new LoadError('unsupported')
	}
	let attachments
	try {
		attachments = await readPdfAttachments(await getPdfJs(), bytes)
	} catch (error) {
		if (error instanceof PdfReadError) {
			throw new LoadError(error.reason === 'password' ? 'pdf-password' : 'pdf-invalid')
		}
		throw error
	}
	const entries = attachments.map((attachment) => toEntry(attachment.name, attachment.description, attachment.bytes))
	return { name, kind, entries, preferred: preferredEntry(entries) }
}
