// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// What a file is, is read from its content. Its name says nothing reliable: the same kind of
// invoice arrives as "factur-x.xml", as "INV001_xrechnung.xml" or under any other name.

export type ContentKind = 'pdf' | 'xml' | 'other'

const PDF_MARKER = [0x25, 0x50, 0x44, 0x46, 0x2d] // "%PDF-"
// PDF readers accept the marker anywhere in the first 1024 bytes.
const PDF_MARKER_WINDOW = 1024

export function looksLikePdf(bytes: Uint8Array): boolean {
	const last = Math.min(bytes.length, PDF_MARKER_WINDOW) - PDF_MARKER.length
	for (let start = 0; start <= last; start++) {
		if (PDF_MARKER.every((value, offset) => bytes[start + offset] === value)) {
			return true
		}
	}
	return false
}

export interface DecodedText {
	text: string
	encoding: string
}

// The encoding of an XML file: from its byte order mark, else from its declaration, else UTF-8.
function xmlEncoding(bytes: Uint8Array): string {
	const [b0, b1, b2] = bytes
	if (b0 === 0xef && b1 === 0xbb && b2 === 0xbf) return 'utf-8'
	if (b0 === 0xff && b1 === 0xfe) return 'utf-16le'
	if (b0 === 0xfe && b1 === 0xff) return 'utf-16be'
	if (b0 === 0x3c && b1 === 0x00) return 'utf-16le'
	if (b0 === 0x00 && b1 === 0x3c) return 'utf-16be'
	let head = ''
	const end = Math.min(bytes.length, 200)
	for (let index = 0; index < end; index++) {
		head += String.fromCharCode(bytes[index]!)
	}
	const match = /^\s*<\?xml[^>]*?\bencoding\s*=\s*["']([A-Za-z][A-Za-z0-9._-]*)["']/.exec(head)
	return match ? match[1]!.toLowerCase() : 'utf-8'
}

export function decodeText(bytes: Uint8Array): DecodedText {
	const encoding = xmlEncoding(bytes)
	try {
		return { text: new TextDecoder(encoding).decode(bytes), encoding }
	} catch {
		// a declared encoding the platform does not know
		return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8' }
	}
}

export function looksLikeXml(bytes: Uint8Array): boolean {
	const head = decodeText(bytes.subarray(0, 512)).text.replace(/^﻿/, '').trimStart()
	return /^<[?!A-Za-z_:]/.test(head)
}

export function contentKind(bytes: Uint8Array): ContentKind {
	if (looksLikePdf(bytes)) return 'pdf'
	if (looksLikeXml(bytes)) return 'xml'
	return 'other'
}
