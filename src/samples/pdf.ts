// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Builds the PDF of the ZUGFeRD sample: one empty page and the invoice as an embedded file, the
// way ZUGFeRD and Factur-X carry it. The viewer reads embedded files and shows no pages, so the
// page stays empty. The file is made for the viewer's own sample button and is not a ZUGFeRD
// invoice to hand to anyone: it lacks what PDF/A-3 asks of one.

const encoder = new TextEncoder()

function literal(value: string): string {
	return `(${value.replace(/[\\()]/g, (character) => `\\${character}`)})`
}

function joined(chunks: Uint8Array[]): Uint8Array {
	const result = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
	let written = 0
	for (const chunk of chunks) {
		result.set(chunk, written)
		written += chunk.length
	}
	return result
}

/** A PDF with one embedded XML file. */
export function pdfWithEmbeddedXml(name: string, content: Uint8Array, description: string): Uint8Array {
	const file = literal(name)
	const objects: Uint8Array[] = [
		// 1: the catalog, with the embedded file in the name tree and as a file associated with the document
		encoder.encode('<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles 6 0 R >> /AF [5 0 R] >>'),
		encoder.encode('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
		encoder.encode('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>'),
		joined([
			encoder.encode(`<< /Type /EmbeddedFile /Subtype /text#2Fxml /Length ${content.length} /Params << /Size ${content.length} >> >>\nstream\n`),
			content,
			encoder.encode('\nendstream'),
		]),
		encoder.encode(`<< /Type /Filespec /F ${file} /UF ${file} /Desc ${literal(description)} /AFRelationship /Alternative /EF << /F 4 0 R /UF 4 0 R >> >>`),
		encoder.encode(`<< /Names [${file} 5 0 R] >>`),
	]

	const chunks: Uint8Array[] = [encoder.encode('%PDF-1.7\n')]
	let position = chunks[0]!.length
	const offsets: number[] = []
	objects.forEach((body, index) => {
		const head = encoder.encode(`${index + 1} 0 obj\n`)
		const tail = encoder.encode('\nendobj\n')
		offsets.push(position)
		chunks.push(head, body, tail)
		position += head.length + body.length + tail.length
	})
	const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
	chunks.push(
		encoder.encode(
			`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}` +
				`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${position}\n%%EOF\n`,
		),
	)
	return joined(chunks)
}
