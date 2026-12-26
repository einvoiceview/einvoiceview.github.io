// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Recognizes what an XML document is from its root element, the namespace of that element and
// the specification identifier it carries. The file name plays no part.

export type Syntax = 'cii' | 'cio' | 'zugferd1' | 'ubl' | 'unknown'

export type DocumentKind =
	| 'invoice'
	| 'creditNote'
	| 'order'
	| 'orderChange'
	| 'orderResponse'
	| 'orderAgreement'
	| 'orderCancellation'
	| 'despatchAdvice'
	| 'receiptAdvice'
	| 'catalogue'
	| 'applicationResponse'
	| 'otherUbl'
	| 'unknown'

export interface Detection {
	syntax: Syntax
	kind: DocumentKind
	rootName: string
	rootNamespace: string
	/** CustomizationID in UBL, the guideline parameter in CII. */
	specification: string | null
	/** ProfileID in UBL, the business process parameter in CII. */
	process: string | null
	typeCode: string | null
	/** Readable name of the specification, when it is a known one. */
	profile: string | null
}

const CII_NAMESPACE_PREFIX = 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:'
const CIO_ROOT = 'SCRDMCCBDACIOMessageStructure'
const CIO_NAMESPACE_PREFIX = 'urn:un:unece:uncefact:data:'
const ZUGFERD1_NAMESPACE = 'urn:ferd:CrossIndustryDocument:invoice:1p0'
const UBL_NAMESPACE = /^urn:oasis:names:specification:ubl:schema:xsd:([A-Za-z]+)-2$/

const UBL_KINDS: Record<string, DocumentKind> = {
	Invoice: 'invoice',
	CreditNote: 'creditNote',
	Order: 'order',
	OrderChange: 'orderChange',
	OrderResponse: 'orderResponse',
	OrderResponseSimple: 'orderResponse',
	OrderCancellation: 'orderCancellation',
	DespatchAdvice: 'despatchAdvice',
	ReceiptAdvice: 'receiptAdvice',
	Catalogue: 'catalogue',
	ApplicationResponse: 'applicationResponse',
}

const UBL_TYPE_CODE_ELEMENTS = ['InvoiceTypeCode', 'CreditNoteTypeCode', 'OrderTypeCode', 'DespatchAdviceTypeCode']

// Document type codes (UNTDID 1001) that make a Cross Industry Invoice a credit note.
const CII_CREDIT_NOTE_CODES = new Set(['81', '83', '261', '381', '396', '532'])

// Document type codes of a Cross Industry Order.
const CIO_KINDS: Record<string, DocumentKind> = {
	'220': 'order',
	'230': 'orderChange',
	'231': 'orderResponse',
}

const PROFILE_NAMES: Record<string, string> = {
	minimum: 'MINIMUM',
	basicwl: 'BASIC WL',
	basic: 'BASIC',
	en16931: 'EN 16931',
	comfort: 'COMFORT',
	extended: 'EXTENDED',
}

function profileName(key: string): string {
	return PROFILE_NAMES[key] ?? key.toUpperCase()
}

/** Readable name for a specification identifier, or null when it is not a known one. */
export function describeSpecification(specification: string): string | null {
	const id = specification.trim().toLowerCase()
	let match: RegExpExecArray | null
	if ((match = /xrechnung_(\d+(?:\.\d+)*)/.exec(id))) {
		return `XRechnung ${match[1]}` + (id.includes('extension:xrechnung') ? ' Extension' : '')
	}
	if ((match = /peppol\.eu:2017:poacc:billing:(\d+(?:\.\d+)*)/.exec(id))) {
		return `Peppol BIS Billing ${match[1]}`
	}
	if ((match = /factur-x\.eu:1p0:([a-z0-9]+)/.exec(id))) {
		return `ZUGFeRD 2 / Factur-X ${profileName(match[1]!)}`
	}
	if ((match = /zugferd\.de:2p0:([a-z0-9]+)/.exec(id))) {
		return `ZUGFeRD 2.0 ${profileName(match[1]!)}`
	}
	if ((match = /^urn:ferd:(?:crossindustrydocument:)?invoice:[^:]+:([a-z0-9]+)/.exec(id))) {
		return `ZUGFeRD 1.0 ${profileName(match[1]!)}`
	}
	if ((match = /order-x\.eu:1p0:([a-z0-9]+)/.exec(id))) {
		return `Order-X ${profileName(match[1]!)}`
	}
	if ((match = /peppol\.eu:poacc:trns:([a-z_]+):(\d+)/.exec(id))) {
		return `Peppol BIS ${match[2]} (${match[1]!.replaceAll('_', ' ')})`
	}
	// The European standard itself, by the year of its version: 2017, and 2026 for its revision.
	if ((match = /^urn:cen\.eu:en16931:(\d{4})(?:#(compliant|conformant)#)?/.exec(id))) {
		if (match[2] === 'compliant') return 'EN 16931 (CIUS)'
		if (match[2] === 'conformant') return 'EN 16931 (Extension)'
		if (id === match[0]) return match[1] === '2017' ? 'EN 16931' : `EN 16931 (${match[1]})`
	}
	return null
}

// Children are matched by local name alone: the namespaces of the building blocks differ between
// the versions of a syntax, their names do not.
function child(parent: Element | null, localName: string): Element | null {
	if (!parent) return null
	for (let node = parent.firstElementChild; node; node = node.nextElementSibling) {
		if (node.localName === localName) return node
	}
	return null
}

function text(element: Element | null): string | null {
	const value = element?.textContent?.trim()
	return value ? value : null
}

export function detect(document: Document): Detection {
	const root = document.documentElement
	const rootName = root.localName
	const rootNamespace = root.namespaceURI ?? ''

	let syntax: Syntax = 'unknown'
	let kind: DocumentKind = 'unknown'
	let specification: string | null = null
	let process: string | null = null
	let typeCode: string | null = null

	const crossIndustry = (contextName: string, headerName: string): void => {
		const context = child(root, contextName)
		specification = text(child(child(context, 'GuidelineSpecifiedDocumentContextParameter'), 'ID'))
		process = text(child(child(context, 'BusinessProcessSpecifiedDocumentContextParameter'), 'ID'))
		typeCode = text(child(child(root, headerName), 'TypeCode'))
	}

	const ubl = UBL_NAMESPACE.exec(rootNamespace)
	if (rootName === 'CrossIndustryInvoice' && rootNamespace.startsWith(CII_NAMESPACE_PREFIX)) {
		syntax = 'cii'
		crossIndustry('ExchangedDocumentContext', 'ExchangedDocument')
		kind = typeCode !== null && CII_CREDIT_NOTE_CODES.has(typeCode) ? 'creditNote' : 'invoice'
	} else if (rootName === CIO_ROOT && rootNamespace.startsWith(CIO_NAMESPACE_PREFIX)) {
		syntax = 'cio'
		crossIndustry('ExchangedDocumentContext', 'ExchangedDocument')
		kind = (typeCode !== null ? CIO_KINDS[typeCode] : undefined) ?? 'order'
	} else if (rootName === 'CrossIndustryDocument' && rootNamespace === ZUGFERD1_NAMESPACE) {
		syntax = 'zugferd1'
		crossIndustry('SpecifiedExchangedDocumentContext', 'HeaderExchangedDocument')
		kind = typeCode !== null && CII_CREDIT_NOTE_CODES.has(typeCode) ? 'creditNote' : 'invoice'
	} else if (ubl && ubl[1] === rootName) {
		syntax = 'ubl'
		specification = text(child(root, 'CustomizationID'))
		kind = UBL_KINDS[rootName] ?? 'otherUbl'
		// An order agreement is written with the root element of an order response.
		if (kind === 'orderResponse' && (specification as string | null)?.includes(':order_agreement:')) {
			kind = 'orderAgreement'
		}
		process = text(child(root, 'ProfileID'))
		for (const name of UBL_TYPE_CODE_ELEMENTS) {
			typeCode ??= text(child(root, name))
		}
	}

	return {
		syntax,
		kind,
		rootName,
		rootNamespace,
		specification,
		process,
		typeCode,
		profile: specification === null ? null : describeSpecification(specification),
	}
}
