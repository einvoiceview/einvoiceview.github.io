// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Lays an XML document out line by line for display: one element per line, indented by depth.
// Many e-invoices are written as a single long line, which nobody can read as it is.

export type TokenKind = 'punct' | 'tag' | 'attr' | 'value' | 'text' | 'comment' | 'omitted'

export interface Token {
	kind: TokenKind
	/** The text to show. For "omitted", the number of characters left out. */
	text: string
}

export interface SourceLine {
	indent: number
	tokens: Token[]
}

const ELEMENT_NODE = 1
const TEXT_NODE = 3
const CDATA_SECTION_NODE = 4
const PROCESSING_INSTRUCTION_NODE = 7
const COMMENT_NODE = 8

// Text longer than this is cut: an invoice can carry a whole PDF as base64 in one element.
const LONG_TEXT = 400
const LONG_TEXT_SHOWN = 120

function escapeText(value: string): string {
	return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function escapeAttribute(value: string): string {
	return escapeText(value).replaceAll('"', '&quot;')
}

function startTag(element: Element, selfClosing: boolean): Token[] {
	const tokens: Token[] = [
		{ kind: 'punct', text: '<' },
		{ kind: 'tag', text: element.tagName },
	]
	for (const attribute of Array.from(element.attributes)) {
		tokens.push(
			{ kind: 'attr', text: ` ${attribute.name}` },
			{ kind: 'punct', text: '="' },
			{ kind: 'value', text: escapeAttribute(attribute.value) },
			{ kind: 'punct', text: '"' },
		)
	}
	tokens.push({ kind: 'punct', text: selfClosing ? '/>' : '>' })
	return tokens
}

function endTag(element: Element): Token[] {
	return [
		{ kind: 'punct', text: '</' },
		{ kind: 'tag', text: element.tagName },
		{ kind: 'punct', text: '>' },
	]
}

function textTokens(value: string): Token[] {
	if (value.length <= LONG_TEXT) {
		return [{ kind: 'text', text: escapeText(value) }]
	}
	return [
		{ kind: 'text', text: escapeText(value.slice(0, LONG_TEXT_SHOWN)) },
		{ kind: 'omitted', text: String(value.length - LONG_TEXT_SHOWN) },
	]
}

function writeElement(element: Element, indent: number, lines: SourceLine[]): void {
	const children = Array.from(element.childNodes)
	if (children.length === 0) {
		lines.push({ indent, tokens: startTag(element, true) })
		return
	}
	const textOnly = children.every((node) => node.nodeType === TEXT_NODE || node.nodeType === CDATA_SECTION_NODE)
	if (textOnly) {
		const value = element.textContent ?? ''
		lines.push({ indent, tokens: [...startTag(element, false), ...textTokens(value), ...endTag(element)] })
		return
	}
	lines.push({ indent, tokens: startTag(element, false) })
	for (const node of children) {
		writeNode(node, indent + 1, lines)
	}
	lines.push({ indent, tokens: endTag(element) })
}

function writeNode(node: Node, indent: number, lines: SourceLine[]): void {
	switch (node.nodeType) {
		case ELEMENT_NODE:
			writeElement(node as Element, indent, lines)
			break
		case COMMENT_NODE:
			lines.push({ indent, tokens: [{ kind: 'comment', text: `<!--${(node as Comment).data}-->` }] })
			break
		case PROCESSING_INSTRUCTION_NODE: {
			const instruction = node as ProcessingInstruction
			lines.push({ indent, tokens: [{ kind: 'comment', text: `<?${instruction.target} ${instruction.data}?>` }] })
			break
		}
		case TEXT_NODE:
		case CDATA_SECTION_NODE: {
			// text between elements: whitespace is layout, anything else is content
			const value = (node as CharacterData).data.trim()
			if (value) {
				lines.push({ indent, tokens: textTokens(value) })
			}
			break
		}
	}
}

export function formatXml(document: Document): SourceLine[] {
	const lines: SourceLine[] = []
	for (const node of Array.from(document.childNodes)) {
		writeNode(node, 0, lines)
	}
	return lines
}
