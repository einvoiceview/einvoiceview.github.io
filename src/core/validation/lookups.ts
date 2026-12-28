// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Some rule sets keep their code lists in a file beside the rules and look values up in it. The
// rules of Factur-X and ZUGFeRD do, for currencies, countries, units and the other lists:
//
//     document('FACTUR-X_EXTENDED_codedb.xml')/codedb/cl[@id=3]/enumeration[@value=$codeValue3]
//
// document() is a function of XSLT, which reads the file from beside the stylesheet. The engine
// here has no such function, and the page may not fetch a file. So these files are given along
// with the rules, and the call is turned into one that hands out the file as it was given.
//
// A lookup of that shape walks the whole list each time: some two thousand units for every line
// of an invoice. Where the expression has exactly the shape above, it becomes a question to a
// table of the list's values instead, which is answered at once and says the same.

import { engine } from './engine.ts'

export const LOOKUP_NAMESPACE = 'urn:einvoiceview:lookup'
export const LOOKUP_PREFIX = 'eivlookup'

/** The files rules look values up in, by rule set and the address the rules give. */
const documents = new Map<string, Document>()

/** The values of a list, by file, the path to the list and the name of the attributes. */
const tables = new Map<string, Set<string>>()

const key = (ruleSet: string, address: string): string => `${ruleSet}/${address}`

/** Keeps a file for the rules of a rule set to look values up in. */
export function keepDocument(ruleSet: string, address: string, text: string): void {
	const name = key(ruleSet, address)
	if (documents.has(name)) return
	const parsed = new DOMParser().parseFromString(text, 'application/xml')
	if (parsed.getElementsByTagName('parsererror').length > 0) throw new Error(`The file ${address} of rule set ${ruleSet} is not well-formed`)
	documents.set(name, parsed)
}

/**
 * Whether a list has an entry with this value: an element `list` under the root element `root`
 * whose attribute `listKey` is `listValue`, with a child `entry` whose attribute `entryKey` is the
 * value asked for. The answer is that of the path the rules write, taken as true or false.
 */
function listed(name: string, root: string, list: string, listKey: string, listValue: string, entry: string, entryKey: string, value: string): boolean {
	const table = [name, root, list, listKey, listValue, entry, entryKey].join('\n')
	let values = tables.get(table)
	if (!values) {
		values = new Set()
		const top = documents.get(name)?.documentElement
		if (top && top.namespaceURI === null && top.localName === root) {
			for (let child = top.firstChild; child; child = child.nextSibling) {
				if (child.nodeType !== 1) continue
				const element = child as Element
				if (element.namespaceURI !== null || element.localName !== list) continue
				// "@id=3" compares as numbers when the rules write a number, "@id='3'" as text
				const own = element.getAttribute(listKey)
				if (own === null || !sameValue(own, listValue)) continue
				for (let item = element.firstChild; item; item = item.nextSibling) {
					if (item.nodeType !== 1) continue
					const itemElement = item as Element
					if (itemElement.namespaceURI !== null || itemElement.localName !== entry) continue
					const itemValue = itemElement.getAttribute(entryKey)
					if (itemValue !== null) values.add(itemValue)
				}
			}
		}
		tables.set(table, values)
	}
	return values.has(value)
}

/** What "@attribute=N" says for a number N written in the rules: the two are compared as numbers. */
function sameValue(attribute: string, written: string): boolean {
	if (written.startsWith('#')) return Number(attribute) === Number(written.slice(1))
	return attribute === written.slice(1)
}

let registered = false

/** Makes the two calls known to the engine. Safe to call more than once. */
export function registerLookups(): void {
	if (registered) return
	registered = true
	engine.registerCustomXPathFunction({ namespaceURI: LOOKUP_NAMESPACE, localName: 'document' }, ['xs:string'], 'node()?', (_context: unknown, name: string) => {
		const found = documents.get(name)
		if (!found) throw new Error(`The rules look values up in ${name}, which was not given`)
		return found as never
	})
	engine.registerCustomXPathFunction(
		{ namespaceURI: LOOKUP_NAMESPACE, localName: 'listed' },
		// the values as text: that is how "@value=$variable" compares what a document holds
		['xs:string', 'xs:string', 'xs:string', 'xs:string', 'xs:string', 'xs:string', 'xs:string', 'xs:string*'],
		'xs:boolean',
		(_context: unknown, name: string, root: string, list: string, listKey: string, listValue: string, entry: string, entryKey: string, values: string[]) =>
			// a general comparison holds when any of the values is in the list
			values.some((value) => listed(name, root, list, listKey, listValue, entry, entryKey, value)),
	)
}

const NAME = '[A-Za-z_][A-Za-z0-9_.-]*'
const QUOTED = `'[^']*'|"[^"]*"`

// document('file')/root/list[@key=3]/entry[@key=$variable], nothing left out and nothing added,
// and only as one side of "or" or "and": there the entries it finds count as true or false, which
// is all the table can say. Anywhere else the path stays a path.
const LIST_LOOKUP = new RegExp(
	`(^\\s*|\\bor\\s+|\\band\\s+)document\\(\\s*(${QUOTED})\\s*\\)/(${NAME})/(${NAME})\\[\\s*@(${NAME})\\s*=\\s*([0-9]+|${QUOTED})\\s*\\]` +
		`/(${NAME})\\[\\s*@(${NAME})\\s*=\\s*\\$(${NAME})\\s*\\](?=\\s*$|\\s+or\\s|\\s+and\\s)`,
	'g',
)
const DOCUMENT_CALL = new RegExp(`\\bdocument\\(\\s*(${QUOTED})\\s*\\)`, 'g')
const OTHER_DOCUMENT_CALL = /(^|[^\w:.$-])document\s*\(/

const quote = (text: string): string => `'${text.replaceAll("'", "''")}'`
const unquote = (literal: string): string => literal.slice(1, -1)

/**
 * Turns the calls of document() in an expression of a rule into calls the engine can answer.
 *
 * @param given  Whether the file a call names came along with the rules.
 */
export function useGivenDocuments(expression: string, ruleSet: string, given: (address: string) => boolean): string {
	if (!expression.includes('document')) return expression
	const name = (literal: string): string => {
		const address = unquote(literal)
		if (!given(address)) throw new Error(`Rule set ${ruleSet} looks values up in ${address}, which was not given`)
		return quote(key(ruleSet, address))
	}
	const result = expression
		.replace(
			LIST_LOOKUP,
			(_whole, before: string, file: string, root: string, list: string, listKey: string, listValue: string, entry: string, entryKey: string, variable: string) => {
				// a number is marked with "#", text with "=", so that the two compare as the rules mean it
				const wanted = /^[0-9]/.test(listValue) ? `#${listValue}` : `=${unquote(listValue)}`
				const fixed = [root, list, listKey, wanted, entry, entryKey].map(quote).join(', ')
				return `${before}${LOOKUP_PREFIX}:listed(${name(file)}, ${fixed}, $${variable})`
			},
		)
		.replace(DOCUMENT_CALL, (_whole, file: string) => `${LOOKUP_PREFIX}:document(${name(file)})`)
	if (OTHER_DOCUMENT_CALL.test(result)) throw new Error(`Rule set ${ruleSet} calls document() in a way that is not supported: ${expression}`)
	return result
}

// The rules of Peppol write their code lists out, in a variable or on the spot, and ask whether
// a code is among them:
//
//     <let name="clUNECERec20" value="tokenize('10 11 13 ...', '\s')"/>
//     some $code in $clUNECERec20 satisfies $code = @unitCode
//
// Taken literally that cuts the list of two thousand units into its codes and walks them, anew
// for every line of an order. Where the expression has exactly this shape, the list becomes a
// table once, and the question is answered from it. The answer is the same: true when one of the
// values asked for is a code of the list.

/** The lists a rule set writes out, in the order they were met: the text of each, and its codes as a table. */
const writtenLists = new Map<string, { texts: string[]; tables: Set<string>[] }>()

// tokenize('A B C', '\s'), with nothing around it
const WRITTEN_LIST = `tokenize\\(\\s*'((?:[^']|'')*)'\\s*,\\s*'\\\\s'\\s*\\)`
const WRITTEN_LIST_ALONE = new RegExp(`^\\s*${WRITTEN_LIST}\\s*$`)

/** The text between the quotes when an expression is a list written out and nothing else, or null. */
export function writtenList(expression: string): string | null {
	return WRITTEN_LIST_ALONE.exec(expression)?.[1] ?? null
}

// a value that is looked for in a list: an attribute, the text of the element, or either of them without the blanks around it
const LOOKED_FOR = `(?:normalize-space\\(\\s*(?:text\\(\\)|\\.|@[\\w.-]+)?\\s*\\)|text\\(\\)|@[\\w.-]+|\\.)`

// some $code in <list> satisfies $code = <value>, or the other way round, and then the end of
// the expression or of the brackets around it: so the whole of what "satisfies" covers is here
const AMONG = new RegExp(
	`some\\s+\\$(${NAME})\\s+in\\s+(\\$${NAME}|${WRITTEN_LIST})\\s+satisfies\\s+` +
		`(?:\\$\\1\\s*=\\s*(${LOOKED_FOR})|(${LOOKED_FOR})\\s*=\\s*\\$\\1)(?=\\s*(?:\\)|$))`,
	'g',
)

/** What tokenize(text, '\s') gives: the pieces between single blanks, tabs and line ends. */
function codes(text: string): string[] {
	return text === '' ? [] : text.split(/[ \t\r\n]/)
}

/**
 * Turns the question whether a value is in a list that is written out into a question to a table.
 *
 * @param lists  The lists the rule file keeps in variables, by the name of the variable: the text
 *               between the quotes of each.
 */
export function useWrittenLists(expression: string, ruleSet: string, lists: Map<string, string>): string {
	if (!expression.includes('satisfies')) return expression
	return expression.replace(AMONG, (whole, _name: string, list: string, onTheSpot: string | undefined, valueAfter: string | undefined, valueBefore: string | undefined) => {
		const text = onTheSpot ?? lists.get(list.slice(1))
		if (text === undefined) return whole
		let own = writtenLists.get(ruleSet)
		if (!own) writtenLists.set(ruleSet, (own = { texts: [], tables: [] }))
		let number = own.texts.indexOf(text)
		if (number < 0) {
			number = own.texts.push(text) - 1
			// the literal as the rule file wrote it has its quotes doubled
			own.tables.push(new Set(codes(text.replaceAll("''", "'"))))
		}
		return `${LOOKUP_PREFIX}:among(${quote(ruleSet)}, ${number}, ${valueAfter ?? valueBefore})`
	})
}

let amongRegistered = false

/** Makes the question to such a table known to the engine. Safe to call more than once. */
export function registerWrittenLists(): void {
	if (amongRegistered) return
	amongRegistered = true
	engine.registerCustomXPathFunction(
		{ namespaceURI: LOOKUP_NAMESPACE, localName: 'among' },
		// the values as text: that is how "$code = @unitCode" compares what a document holds
		['xs:string', 'xs:integer', 'xs:string*'],
		'xs:boolean',
		(_context: unknown, ruleSet: string, number: number, values: string[]) => {
			const table = writtenLists.get(ruleSet)?.tables[number]
			if (!table) throw new Error(`The rule set ${ruleSet} has no written list with the number ${number}`)
			return values.some((value) => table.has(value))
		},
	)
}
