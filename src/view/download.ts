// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

/** Hands a file that exists only in the page's memory to the browser as a download. */
export function downloadBytes(name: string, bytes: Uint8Array): void {
	const url = URL.createObjectURL(new Blob([bytes.slice()], { type: 'application/octet-stream' }))
	const link = document.createElement('a')
	link.href = url
	// the name comes out of the document: nothing in it may act as a path
	link.download = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') || 'file'
	link.click()
	window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** The bytes of a base64 text, or null when the text is not base64. */
export function decodeBase64(content: string): Uint8Array | null {
	try {
		const binary = atob(content.replace(/\s+/g, ''))
		const bytes = new Uint8Array(binary.length)
		for (let index = 0; index < binary.length; index++) {
			bytes[index] = binary.charCodeAt(index)
		}
		return bytes
	} catch {
		return null
	}
}
