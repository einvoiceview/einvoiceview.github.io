// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// A generic outline of any XML document: every element with a readable label, its value and its
// attributes. It is what the viewer shows for a document type that has no layout of its own, so
// that no file ends in an empty screen.

export interface OutlineAttribute {
	name: string
	value: string
}

export interface OutlineNode {
	/** The element name as written in the file, with its prefix. */
	name: string
	/** The local name split into words: "BuyerCustomerParty" becomes "Buyer Customer Party". */
	label: string
	attributes: OutlineAttribute[]
	/** The element's own text, trimmed. Empty for an element that only holds other elements. */
	value: string
	children: OutlineNode[]
}

const ELEMENT_NODE = 1
const TEXT_NODE = 3
const CDATA_SECTION_NODE = 4

const XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/'
const SCHEMA_INSTANCE_NAMESPACE = 'http://www.w3.org/2001/XMLSchema-instance'

export function humanize(localName: string): string {
	return localName
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.replace(/[_.-]+/g, ' ')
		.trim()
}

function outlineOf(element: Element): OutlineNode {
	const attributes: OutlineAttribute[] = []
	for (const attribute of Array.from(element.attributes)) {
		// namespace declarations and schema hints say nothing about the document's content
		if (attribute.namespaceURI === XMLNS_NAMESPACE || attribute.name === 'xmlns') continue
		if (attribute.namespaceURI === SCHEMA_INSTANCE_NAMESPACE) continue
		attributes.push({ name: attribute.name, value: attribute.value })
	}

	let value = ''
	const children: OutlineNode[] = []
	for (const node of Array.from(element.childNodes)) {
		if (node.nodeType === ELEMENT_NODE) {
			children.push(outlineOf(node as Element))
		} else if (node.nodeType === TEXT_NODE || node.nodeType === CDATA_SECTION_NODE) {
			value += (node as CharacterData).data
		}
	}

	return {
		name: element.tagName,
		label: humanize(element.localName),
		attributes,
		value: value.trim(),
		children,
	}
}

export function buildOutline(document: Document): OutlineNode {
	return outlineOf(document.documentElement)
}

/** The number of elements in an outline, the node itself included. */
export function countNodes(node: OutlineNode): number {
	return node.children.reduce((total, child) => total + countNodes(child), 1)
}
