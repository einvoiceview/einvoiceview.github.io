// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { decodeText } from './bytes.ts'

export interface ParsedXml {
	/** The file as text, decoded with the encoding it declares. */
	text: string
	encoding: string
	/** Null when the file is not well-formed. */
	document: Document | null
	/** What the parser said about a file that is not well-formed. */
	error: string | null
}

// A browser reports a malformed file as a document that contains a <parsererror> element.
const PARSER_ERROR_NAMESPACES = new Set([
	'http://www.mozilla.org/newlayout/xml/parsererror.xml', // Firefox
	'http://www.w3.org/1999/xhtml', // Chrome, Safari
])

export function parseXml(bytes: Uint8Array): ParsedXml {
	const { text, encoding } = decodeText(bytes)
	let document: Document
	try {
		document = new DOMParser().parseFromString(text, 'application/xml')
	} catch (error) {
		return { text, encoding, document: null, error: error instanceof Error ? error.message : String(error) }
	}
	const error = parserError(document)
	return error === null ? { text, encoding, document, error: null } : { text, encoding, document: null, error }
}

function parserError(document: Document): string | null {
	for (const node of Array.from(document.getElementsByTagName('parsererror'))) {
		if (PARSER_ERROR_NAMESPACES.has(node.namespaceURI ?? '')) {
			// Chrome wraps its message in boilerplate; the message itself is in the <div>.
			const detail = node.getElementsByTagName('div')[0] ?? node
			return (detail.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
		}
	}
	return null
}
