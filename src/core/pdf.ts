// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Reads the files embedded in a PDF. All of them, whatever they are called: which of them is the
// invoice is decided later from their content.

export interface PdfAttachment {
	name: string
	description: string
	bytes: Uint8Array
}

export class PdfReadError extends Error {
	reason: 'password' | 'invalid'

	constructor(reason: 'password' | 'invalid', cause?: unknown) {
		super(`PDF could not be read: ${reason}`, { cause })
		this.name = 'PdfReadError'
		this.reason = reason
	}
}

// The part of pdf.js this module uses. The browser passes the regular build, the tests and the
// survey tool pass the build for Node.
interface PdfAttachmentInfo {
	filename: string
	description: string
	content?: Uint8Array | null
}

interface PdfDocument {
	getAttachments(): Promise<Map<string, PdfAttachmentInfo> | null>
	getAttachmentContent(id: string): Promise<Uint8Array | null>
}

interface PdfLoadingTask {
	promise: Promise<PdfDocument>
	destroy(): Promise<void>
}

export interface PdfJs {
	getDocument(source: {
		data: Uint8Array
		useWorkerFetch: boolean
		useWasm: boolean
		enableXfa: boolean
		verbosity: number
	}): PdfLoadingTask
}

/**
 * The embedded files of a PDF, in the order of its name tree. pdf.js takes over the buffer behind
 * `data`, so the caller cannot use it afterwards.
 */
export async function readPdfAttachments(pdfjs: PdfJs, data: Uint8Array): Promise<PdfAttachment[]> {
	// Nothing here needs the network or page rendering: no font or character map downloads, no
	// WebAssembly decoders, no forms.
	const task = pdfjs.getDocument({ data, useWorkerFetch: false, useWasm: false, enableXfa: false, verbosity: 0 })
	let document: PdfDocument
	try {
		document = await task.promise
	} catch (error) {
		const name = error instanceof Error ? error.name : ''
		throw new PdfReadError(name === 'PasswordException' ? 'password' : 'invalid', error)
	}
	try {
		const attachments: PdfAttachment[] = []
		const listed = await document.getAttachments()
		if (listed) {
			for (const [id, info] of listed) {
				const content = info.content ?? (await document.getAttachmentContent(id))
				attachments.push({
					name: info.filename || id,
					description: info.description ?? '',
					bytes: content ?? new Uint8Array(0),
				})
			}
		}
		return attachments
	} catch (error) {
		throw new PdfReadError('invalid', error)
	} finally {
		await task.destroy()
	}
}
