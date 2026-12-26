// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Builds small PDF files with embedded files, so that the tests need no binary fixtures and no
// documents from real business partners.

export interface FixtureAttachment {
	name: string
	content: string
	description?: string
}

export interface FixtureOptions {
	/**
	 * Puts the embedded files two levels down in the name tree instead of directly into its root.
	 * PDF allows both, and a reader that only looks at the root finds nothing.
	 */
	nestedNameTree?: boolean
}

const encoder = new TextEncoder()

function literal(value: string): string {
	return `(${value.replace(/[\\()]/g, (character) => `\\${character}`)})`
}

export function buildPdf(attachments: FixtureAttachment[], options: FixtureOptions = {}): Uint8Array {
	// a name tree lists its keys in sorted order
	const sorted = [...attachments].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
	const objects: Uint8Array[] = []
	const add = (body: string | Uint8Array): number => {
		objects.push(typeof body === 'string' ? encoder.encode(body) : body)
		return objects.length
	}
	const reserve = (): number => add('')
	const set = (id: number, body: string): void => {
		objects[id - 1] = encoder.encode(body)
	}

	const catalog = reserve()
	const pages = reserve()
	const page = add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 595 842] >>`)
	set(pages, `<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`)

	const entries: string[] = []
	for (const attachment of sorted) {
		const data = encoder.encode(attachment.content)
		const header = encoder.encode(
			`<< /Type /EmbeddedFile /Subtype /text#2Fxml /Length ${data.length} /Params << /Size ${data.length} >> >>\nstream\n`,
		)
		const footer = encoder.encode('\nendstream')
		const stream = new Uint8Array(header.length + data.length + footer.length)
		stream.set(header, 0)
		stream.set(data, header.length)
		stream.set(footer, header.length + data.length)
		const file = add(stream)
		const name = literal(attachment.name)
		const description = attachment.description ? ` /Desc ${literal(attachment.description)}` : ''
		const spec = add(`<< /Type /Filespec /F ${name} /UF ${name}${description} /AFRelationship /Data /EF << /F ${file} 0 R >> >>`)
		entries.push(`${name} ${spec} 0 R`)
	}

	let names = ''
	if (sorted.length > 0) {
		const limits = `/Limits [${literal(sorted[0]!.name)} ${literal(sorted[sorted.length - 1]!.name)}]`
		let tree: number
		if (options.nestedNameTree) {
			const leaf = add(`<< ${limits} /Names [${entries.join(' ')}] >>`)
			const middle = add(`<< ${limits} /Kids [${leaf} 0 R] >>`)
			tree = add(`<< /Kids [${middle} 0 R] >>`)
		} else {
			tree = add(`<< /Names [${entries.join(' ')}] >>`)
		}
		names = ` /Names << /EmbeddedFiles ${tree} 0 R >>`
	}
	set(catalog, `<< /Type /Catalog /Pages ${pages} 0 R${names} >>`)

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
				`trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${position}\n%%EOF\n`,
		),
	)

	const result = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
	let written = 0
	for (const chunk of chunks) {
		result.set(chunk, written)
		written += chunk.length
	}
	return result
}
