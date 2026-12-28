// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Checks a document against the XML schema of its syntax: which elements may stand where, in
// which order, how often, and what a value has to look like. The business rules come after this
// and take it for granted: on a document that breaks the schema they can fail in odd ways.
//
// The check is done by libxml2, the reference XML library, compiled to WebAssembly
// (libxml2-wasm). It reads the document from its bytes, on its own; nothing is shared with the
// rule evaluator.

import { XmlBufferInputProvider, XmlDocument, XmlValidateError, XsdValidator, xmlRegisterInputProvider } from 'libxml2-wasm'
import type { SchemaId } from './rule-sets.ts'

export interface SchemaFinding {
	/** The line of the file the finding is about, when the library names one. */
	line: number | null
	message: string
}

/** The files of a schema set by their path inside it, as text. */
export type SchemaFiles = Record<string, string>

// Which file of a set describes which root element. The schema of a ZUGFeRD and Factur-X profile
// is named after the profile as the package names it.
const profile = (name: string): Record<string, string> => ({ CrossIndustryInvoice: `Factur-X_1.10.0_${name}.xsd` })

const ENTRIES: Record<SchemaId, Record<string, string>> = {
	'ubl-2.1': {
		Invoice: 'maindoc/UBL-Invoice-2.1.xsd',
		CreditNote: 'maindoc/UBL-CreditNote-2.1.xsd',
	},
	'cii-d16b': {
		CrossIndustryInvoice: 'CrossIndustryInvoice_100pD16B.xsd',
	},
	'facturx-minimum': profile('MINIMUM'),
	'facturx-basicwl': profile('BASICWL'),
	'facturx-basic': profile('BASIC'),
	'facturx-en16931': profile('EN16931'),
	'facturx-extended': profile('EXTENDED'),
}

// The library writes element names with their full namespace. Readers know these by prefix.
const PREFIXES: Record<string, string> = {
	'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2': 'cbc',
	'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2': 'cac',
	'urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2': 'ext',
	'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100': 'rsm',
	'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100': 'ram',
	'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100': 'udt',
	'urn:un:unece:uncefact:data:standard:QualifiedDataType:100': 'qdt',
}

/** More findings than this are not collected: a badly broken file produces thousands. */
const MAX_FINDINGS = 100

// The schema files of a set import each other by relative address. They are handed to the
// library under made-up addresses, from memory: nothing is read from disk or network.
const BASE = 'file:///einvoiceview/schemas/'
let provider: XmlBufferInputProvider | null = null
const loaded = new Set<SchemaId>()
const validators = new Map<string, XsdValidator>()

function address(id: SchemaId, path: string): string {
	return `${BASE}${id}/${path}`
}

function validator(id: SchemaId, entry: string, files: SchemaFiles): XsdValidator {
	const key = address(id, entry)
	let ready = validators.get(key)
	if (!ready) {
		if (!provider) {
			provider = new XmlBufferInputProvider({})
			xmlRegisterInputProvider(provider)
		}
		if (!loaded.has(id)) {
			const encoder = new TextEncoder()
			for (const [path, text] of Object.entries(files)) {
				provider.addBuffer(address(id, path), encoder.encode(text))
			}
			loaded.add(id)
		}
		const source = files[entry]
		if (source === undefined) throw new Error(`Schema set ${id} lacks ${entry}`)
		const schema = XmlDocument.fromString(source, { url: key })
		ready = XsdValidator.fromDoc(schema)
		validators.set(key, ready)
	}
	return ready
}

function readable(message: string): string {
	return message
		.replace(/\{([^}]*)\}/g, (_whole, namespace: string) => (PREFIXES[namespace] ? `${PREFIXES[namespace]}:` : ''))
		.replace(/\s+/g, ' ')
		.trim()
}

/**
 * The findings of the schema check, empty for a valid document.
 *
 * @param bytes The file as it is, so that the library reads it in the encoding it declares.
 */
export function validateSchema(id: SchemaId, files: SchemaFiles, bytes: Uint8Array): SchemaFinding[] {
	let document: XmlDocument
	try {
		document = XmlDocument.fromBuffer(bytes)
	} catch (error) {
		return [{ line: null, message: error instanceof Error ? error.message : String(error) }]
	}
	try {
		const root = document.root.name
		const entry = ENTRIES[id][root]
		if (entry === undefined) {
			return [{ line: null, message: `The schema ${id} does not describe a document that starts with ${root}.` }]
		}
		validator(id, entry, files).validate(document)
		return []
	} catch (error) {
		if (!(error instanceof XmlValidateError)) throw error
		const findings: SchemaFinding[] = []
		const seen = new Set<string>()
		for (const detail of error.details) {
			const finding = { line: detail.line > 0 ? detail.line : null, message: readable(detail.message) }
			const key = `${finding.line} ${finding.message}`
			if (seen.has(key)) continue
			seen.add(key)
			findings.push(finding)
			if (findings.length >= MAX_FINDINGS) break
		}
		return findings
	} finally {
		document.dispose()
	}
}
