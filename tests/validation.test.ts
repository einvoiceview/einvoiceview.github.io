// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { describe, expect, it } from 'vitest'
import { detect, type Detection } from '../src/core/detect.ts'
import { createDomFacade, inBucket } from '../src/core/validation/dom-facade.ts'
import { engine } from '../src/core/validation/engine.ts'
import { describeLocation, validate } from '../src/core/validation/evaluate.ts'
import { Cancelled, validateDocument } from '../src/core/validation/index.ts'
import { readConfiguration, scenarioOf } from '../src/core/validation/levels.ts'
import { useKeys } from '../src/core/validation/keys.ts'
import { useGivenDocuments, useWrittenLists } from '../src/core/validation/lookups.ts'
import { dayExists, exactly, exactSum, repairNumbers } from '../src/core/validation/repairs.ts'
import { applicableRuleSets, applicableSchemas } from '../src/core/validation/rule-sets.ts'
import { compileRules, contextToSelections, prepare } from '../src/core/validation/schematron.ts'
import { parseXml } from '../src/core/xml.ts'
import { countForTab, groupFindings, summarize } from '../src/view/validation-view.ts'
import { loadLevelsFromDisk, loadRulesFromDisk, sourcesFromDisk } from '../tools/node-rules.ts'
import { catalogue, orderCancellation, orderResponse } from './helpers/family.ts'
import { pairedCiiInvoice, pairedUblInvoice } from './helpers/invoices.ts'
import { fullUblOrder, orderX } from './helpers/orders.ts'
import { basicInvoice, basicWlInvoice, en16931Invoice, extendedInvoice, minimumInvoice } from './helpers/profiles.ts'
import { ciiInvoice, crossIndustryOrder, ublDocument, ublInvoice, ublOrder, zugferd1Invoice } from './helpers/samples.ts'

function parse(text: string): Document {
	const parsed = parseXml(new TextEncoder().encode(text))
	if (!parsed.document) throw new Error(`sample is not well-formed: ${parsed.error}`)
	return parsed.document
}

// A small rule file that uses everything the published ones use: variables with global scope, a
// helper function written in XSLT, an assertion with a value in its message, a report, the three
// severities, and two rules in one pattern of which only the first that matches applies.
const RULES = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" queryBinding="xslt2">
	<ns prefix="t" uri="urn:test"/>
	<ns prefix="f" uri="functions"/>
	<let name="limit" value="10"/>
	<xsl:function name="f:checksum" as="xs:boolean">
		<xsl:param name="digits" as="xs:string"/>
		<xsl:variable name="clean" select="translate($digits, ' ', '')"/>
		<xsl:sequence select="xs:integer($clean) mod 97 = 1"/>
	</xsl:function>
	<pattern id="items">
		<rule context="t:item[@kind = 'special']">
			<assert id="S-1" flag="warning" test="@price">The special item <value-of select="@id"/> has no price.</assert>
		</rule>
		<rule context="t:item">
			<assert id="I-1" test="xs:decimal(@price) le $limit">The element <name/> costs more than <value-of select="$limit"/>.</assert>
			<report id="I-2" flag="information" test="@note">The item has a note.</report>
		</rule>
	</pattern>
	<pattern id="totals">
		<let name="rounding" value="0.01"/>
		<rule context="/t:list">
			<let name="total" value="sum(t:item/xs:decimal(@price))"/>
			<assert id="L-1" test="$total + $rounding = xs:decimal(@total)">The total is wrong.</assert>
		</rule>
		<rule context="t:account">
			<assert id="B-1" test="f:checksum(string(.))">The checksum is wrong.</assert>
			<assert id="B-2" test="format-integer(xs:integer(@branch), '000') = @padded">The branch is not padded.</assert>
		</rule>
	</pattern>
</schema>`

const NS = 'xmlns="urn:test"'

async function check(document: string) {
	const rules = compileRules('test', RULES)
	const result = await validate(rules, parse(document))
	return {
		failed: result.findings.map((finding) => finding.id),
		findings: result.findings,
		unevaluated: result.unevaluated.map((entry) => entry.id),
	}
}

describe('the rule evaluator', () => {
	it('passes a document that meets every rule', async () => {
		const result = await check(`<list ${NS} total="0.31"><item price="0.1"/><item price="0.2"/></list>`)
		expect(result).toMatchObject({ failed: [], unevaluated: [] })
	})

	it('reports a failed assertion with its severity, text and place', async () => {
		const result = await check(`<list ${NS} total="12.01"><item price="1"/><item price="11"/></list>`)
		expect(result.findings).toEqual([
			{
				ruleSet: 'test',
				id: 'I-1',
				severity: 'fatal',
				message: 'The element item costs more than 10.',
				location: '/list/item[2]',
			},
		])
	})

	it('raises a report when its test holds', async () => {
		const result = await check(`<list ${NS} total="1.01"><item price="1" note="fragile"/></list>`)
		expect(result.findings).toMatchObject([{ id: 'I-2', severity: 'information', message: 'The item has a note.' }])
	})

	it('checks a node with the first rule of a pattern that matches it, and no other', async () => {
		// the special item has no price: the second rule would fail on it, but it is not asked
		const result = await check(`<list ${NS} total="0.01"><item kind="special" id="A7"/></list>`)
		expect(result.findings).toMatchObject([{ id: 'S-1', severity: 'warning', message: 'The special item A7 has no price.' }])
		expect(result.unevaluated).toEqual([])
	})

	it('skips a rule that cannot be evaluated and still checks the others', async () => {
		const result = await check(`<list ${NS} total="1.01"><item price="eins"/><item price="11"/></list>`)
		expect(result.failed).toEqual(['I-1'])
		expect(result.unevaluated.sort()).toEqual(['I-1', 'L-1'])
	})
})

describe('the repairs for what the engine cannot compute', () => {
	it('adds decimals exactly: 0.1 + 0.2 + 0.01 is 0.31', async () => {
		expect((await check(`<list ${NS} total="0.31"><item price="0.1"/><item price="0.2"/></list>`)).failed).toEqual([])
		// three times 3.3 is 9.899999999999999 in floating point
		const thirds = '<item price="3.3"/><item price="3.3"/><item price="3.3"/>'
		expect((await check(`<list ${NS} total="9.91">${thirds}</list>`)).failed).toEqual([])
		expect((await check(`<list ${NS} total="9.92">${thirds}</list>`)).failed).toEqual(['L-1'])
	})

	it('subtracts and sums where the digits in front cancel', async () => {
		// 18310.63 - 17808.00 is 502.630000000001 in floating point: wrong in the fifteenth digit
		const items = '<item price="18310.63"/><item price="-17808.00"/>'
		const total = async (value: string) => (await check(`<list ${NS} total="${value}">${items}</list>`)).failed.filter((id) => id === 'L-1')
		expect(await total('502.64')).toEqual([])
		expect(await total('502.65')).toEqual(['L-1'])
	})

	it('computes on the decimal digits of the values', () => {
		expect(exactly('subtract', 18310.63, 17808)).toBe(502.63)
		expect(exactly('add', 0.1, 0.2)).toBe(0.3)
		expect(exactly('add', 336.9, 0.01)).toBe(336.91)
		expect(exactly('subtract', 0.1, 0.3)).toBe(-0.2)
		expect(exactly('multiply', 1.15, 100)).toBe(115)
		expect(exactly('multiply', 3.3, 3)).toBe(9.9)
		expect(exactly('multiply', -0.07, 100)).toBe(-7)
		expect(exactly('add', 1e-7, 2e-7)).toBe(3e-7)
		expect(exactly('multiply', 1e21, 10)).toBe(1e22)
		expect(exactly('add', 5, 7)).toBe(12)
		expect(exactSum([0.1, 0.2, 0.3])).toBe(0.6)
		expect(exactSum([10000.1, -9999.9, 0.01])).toBe(0.21)
		expect(exactSum([])).toBe(0)
		// what floating point gives for the same
		expect(18310.63 - 17808).not.toBe(502.63)
		expect(1.15 * 100).not.toBe(115)
		expect(10000.1 - 9999.9 + 0.01).not.toBe(0.21)
	})

	it('repairs decimals only: an integer stays an integer and a double a double', async () => {
		const rules = compileRules(
			'types',
			`<schema xmlns="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2">
				<ns prefix="t" uri="urn:test"/>
				<pattern id="types">
					<rule context="/t:list">
						<assert id="T-1" test="xs:decimal(@a) - xs:decimal(@b) = xs:decimal(@c)">The difference of two decimals is wrong.</assert>
						<assert id="T-2" test="xs:decimal('1.15') * 100 = 115 and xs:decimal('0.1') + xs:decimal('0.2') = 0.3">A product or a sum of decimals is wrong.</assert>
						<assert id="T-3" test="(3 - 1) instance of xs:integer and (3 * 2) instance of xs:integer and sum((1, 2)) instance of xs:integer">An integer did not stay one.</assert>
						<assert id="T-4" test="(xs:double('0.1') + xs:double('0.2')) instance of xs:double and xs:double('0.1') + xs:double('0.2') != 0.3">A double did not stay one.</assert>
						<assert id="T-5" test="(@a - 1) instance of xs:double and empty(() + 1) and empty(sum(()) [. != 0])">A value without a type, or no value, is handled wrong.</assert>
						<assert id="T-6" test="xs:decimal(@a) - xs:decimal(@b) - xs:decimal(@c) = 0 and (xs:decimal(@a) - xs:decimal(@b)) * 100 = 50263">A chain of operations is wrong.</assert>
						<assert id="T-7" test="sum((xs:decimal(@a), -xs:decimal(@b))) = xs:decimal(@c) and sum((), 0.5) = 0.5">A sum is wrong.</assert>
					</rule>
				</pattern>
			</schema>`,
		)
		const result = await validate(rules, parse(`<list ${NS} a="18310.63" b="17808.00" c="502.63"/>`))
		expect(result.findings.map((finding) => finding.id)).toEqual([])
		expect(result.unevaluated).toEqual([])
	})

	it('computes the remainder of a number with 24 digits, as the IBAN checksum needs', async () => {
		const account = (digits: string) => `<list ${NS} total="0.01"><account branch="7" padded="007">${digits}</account></list>`
		expect((await check(account('512108001245126199131475'))).failed).toEqual([])
		expect((await check(account('5121 0800 1245 1261 9913 1475'))).failed).toEqual([])
		expect((await check(account('512108001245126198131475'))).failed).toEqual(['B-1'])
	})

	it('pads a formatted integer with zeros', async () => {
		const account = (padded: string) => `<list ${NS} total="0.01"><account branch="7" padded="${padded}">98</account></list>`
		expect((await check(account('007'))).failed).toEqual([])
		expect((await check(account('7'))).failed).toEqual(['B-2'])
	})

	it('rewrites only the spots that need it', () => {
		expect(repairNumbers("xs:integer(string-join(('1', '2'), '')) mod 97 = 1")).toBe(
			"eivexact:bigmod(string(string-join(('1', '2'), '')), 97) = 1",
		)
		expect(repairNumbers('xs:decimal(a) + xs:decimal(b)')).toBe('xs:decimal(a) + xs:decimal(b)')
		expect(repairNumbers("format-integer($n, '00')")).toBe("eivexact:format-integer($n, '00')")
		expect(repairNumbers("my:format-integer($n, '00')")).toBe("my:format-integer($n, '00')")
	})
})

describe('contextToSelections', () => {
	it('lets every branch that does not start at the root match anywhere, and keeps the branches apart', () => {
		expect(contextToSelections('cac:InvoiceLine | cac:CreditNoteLine')).toEqual(['//cac:InvoiceLine', '//cac:CreditNoteLine'])
		expect(contextToSelections('/ubl:Invoice | /cn:CreditNote')).toEqual(['/ubl:Invoice', '/cn:CreditNote'])
		expect(contextToSelections("cac:A[cbc:B = 'x|y']/cac:C[(a | b) = 1]")).toEqual(["//cac:A[cbc:B = 'x|y']/cac:C[(a | b) = 1]"])
	})
})

// Unions are where the engine is slow on long documents, so they are evaluated another way than
// the engine would. These rules say what that must not change.
const UNION_RULES = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2">
	<ns prefix="t" uri="urn:test"/>
	<pattern id="contexts">
		<rule context="t:b | t:a[@n] | t:*[@n = '2']">
			<report id="C-1" test="true()">Checked <value-of select="@n"/>.</report>
		</rule>
	</pattern>
	<pattern id="tests">
		<rule context="/t:list">
			<assert id="U-1" test="string-join((t:a | t:b)/@n, '') = '123'">The union is not in document order.</assert>
			<assert id="U-2" test="count(t:a | t:b | t:c) = 3">The union of three names counts wrong.</assert>
			<assert id="U-3" test="(t:a | t:b)[1]/@n = '1' and (t:a | t:b)[last()]/@n = '3'">The positions in the union are wrong.</assert>
			<assert id="U-4" test="count(t:a[@n] | t:b) = 3 and count(t:a | t:b/t:d) = 2">A union of other things than names counts wrong.</assert>
			<assert id="U-5" test="count(//(t:a | t:d)) = 2">The union below a descendant step counts wrong.</assert>
		</rule>
	</pattern>
</schema>`

describe('unions', () => {
	const document = `<list ${NS}><b n="1"><d/></b><a n="2"/><b n="3"/></list>`

	it('checks the nodes of a context with alternatives in document order, each once', async () => {
		const result = await validate(compileRules('unions', UNION_RULES), parse(document))
		const contexts = result.findings.filter((finding) => finding.id === 'C-1')
		expect(contexts.map((finding) => finding.location)).toEqual(['/list/b[1]', '/list/a', '/list/b[2]'])
		expect(contexts.map((finding) => finding.message)).toEqual(['Checked 1.', 'Checked 2.', 'Checked 3.'])
	})

	it('gives a union of names the nodes, the order and the positions it has', async () => {
		const result = await validate(compileRules('unions', UNION_RULES), parse(document))
		expect(result.findings.filter((finding) => finding.id !== 'C-1')).toEqual([])
		expect(result.unevaluated).toEqual([])
	})

	it('turns a union of names into one step and leaves any other union alone', () => {
		const rules = compileRules('unions', UNION_RULES)
		const unions = (expression: string): number => {
			const ready = prepare(expression, rules, [])
			if (typeof ready === 'string') throw new Error('the expression was not parsed')
			return ready.getElementsByTagNameNS('http://www.w3.org/2005/XQueryX', 'unionOp').length
		}
		expect(unions('(t:a | t:b)/@n')).toBe(0)
		expect(unions('count(t:a | t:b | t:c)')).toBe(0)
		expect(unions('count(t:a[@n] | t:b)')).toBe(1)
		expect(unions('count(t:a | t:b/t:d)')).toBe(1)
		expect(unions('count(t:a | @n)')).toBe(1)
	})
})

// "//name" is evaluated as one walk through the document where that selects the same nodes. It
// does not where a predicate counts positions: there are two groups here, so "the first b of
// its parent" is two nodes and "the first b of all" would be one.
const DESCENDANT_RULES = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2">
	<ns prefix="t" uri="urn:test"/>
	<pattern id="contexts">
		<rule context="t:g/t:b[@n > 1]">
			<report id="D-0" test="true()">Checked <value-of select="@n"/>.</report>
		</rule>
	</pattern>
	<pattern id="tests">
		<rule context="/t:list">
			<assert id="D-1" test="count(//t:b) = 3 and count(//t:b[@n]) = 3 and count(//t:b[@n = '2']) = 1">A plain descendant step counts wrong.</assert>
			<assert id="D-2" test="string-join(//t:b[not(@n = '2')]/@n, '') = '13'">The descendants are not in document order.</assert>
			<assert id="D-3" test="count(//t:b[1]) = 2 and string-join(//t:b[1]/@n, '') = '13'">The first of each parent is wrong.</assert>
			<assert id="D-4" test="string-join(//t:b[last()]/@n, '') = '23' and count(//t:b[position() = 2]) = 1">The positions within each parent are wrong.</assert>
			<assert id="D-5" test="count(//t:b[xs:integer(@n)]) = 2">A predicate with a number as its value is not taken as a position.</assert>
			<assert id="D-6" test="count(//t:b[@n][1]) = 2 and count(//t:b[exists(@n) and position() = 1]) = 2">A position behind another predicate is wrong.</assert>
			<assert id="D-7" test="count(t:g//t:b) = 3 and count(t:g[1]//t:b) = 2 and count(//t:g//t:b[1]) = 2">A descendant step inside a path is wrong.</assert>
			<assert id="D-8" test="count(//(t:b | t:c)) = 4 and count(//(t:b | t:c)[1]) = 2 and count(//*) = 7">A descendant step before brackets or a wildcard is wrong.</assert>
			<assert id="D-9" test="count(//t:g[t:b/@n = '3']/t:b) = 1 and count(//t:list) = 1">A descendant step before another step is wrong.</assert>
		</rule>
	</pattern>
</schema>`

describe('descendant steps', () => {
	const document = `<list ${NS}><g><b n="1"/><b n="2"/><c/></g><g><b n="3"/></g></list>`

	it('selects with "//" what the two steps it stands for select', async () => {
		const result = await validate(compileRules('descendants', DESCENDANT_RULES), parse(document))
		expect(result.findings.filter((finding) => finding.id !== 'D-0')).toEqual([])
		expect(result.unevaluated).toEqual([])
		expect(result.findings.filter((finding) => finding.id === 'D-0').map((finding) => finding.location)).toEqual([
			'/list/g[1]/b[2]',
			'/list/g[2]/b',
		])
	})

	it('walks the document once where no predicate counts positions, and only there', () => {
		const rules = compileRules('descendants', DESCENDANT_RULES)
		const everyNodeSteps = (expression: string): number => {
			const ready = prepare(expression, rules, [])
			if (typeof ready === 'string') throw new Error('the expression was not parsed')
			return Array.from(ready.getElementsByTagNameNS('http://www.w3.org/2005/XQueryX', 'xpathAxis')).filter(
				(axis) => axis.textContent === 'descendant-or-self',
			).length
		}
		expect(everyNodeSteps('//t:b')).toBe(0)
		expect(everyNodeSteps("//t:b[@n = '2'][not(t:c)]/@n")).toBe(0)
		expect(everyNodeSteps('t:g//t:b[t:c or exists(@n)]')).toBe(0)
		expect(everyNodeSteps('//(t:b | t:c)')).toBe(0)
		expect(everyNodeSteps('//t:b[1]')).toBe(1)
		expect(everyNodeSteps('//t:b[last()]')).toBe(1)
		expect(everyNodeSteps('//t:b[@n and position() = 1]')).toBe(1)
		expect(everyNodeSteps('//t:b[xs:integer(@n)]')).toBe(1)
		expect(everyNodeSteps('//t:b[$limit]')).toBe(1)
		expect(everyNodeSteps('//(t:b | t:c)[1]')).toBe(1)
		expect(everyNodeSteps('//@n')).toBe(1)
		expect(everyNodeSteps('//text()')).toBe(1)
	})
})

// A path from the root of the document is evaluated once per document and its nodes are handed
// to every expression that names it. These rules say what that must not change.
const ROOT_PATH_RULES = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2">
	<ns prefix="t" uri="urn:test"/>
	<pattern id="lines">
		<rule context="t:item">
			<assert id="R-1" test="not(@unit) or /t:list/t:item/@unit = 'kg'">No item of the list is in kilograms.</assert>
			<assert id="R-2" test="count(//t:item) = xs:integer(/t:list/@count)">The list has <value-of select="count(//t:item)"/> items, not <value-of select="/t:list/@count"/>.</assert>
			<assert id="R-3" test="every $n in (1, 2) satisfies count(/t:list/t:item[xs:integer(@n) = $n]) = 1">The numbers 1 and 2 are not there once each.</assert>
			<assert id="R-4" test="exists(/t:list/t:item[xs:decimal(@price) > 5])">No item costs more than 5.</assert>
			<assert id="R-5" test="@n = '1' or exists(/t:list/t:item[xs:decimal(@price) > 5])">Not the first item, and none costs more than 5.</assert>
		</rule>
	</pattern>
</schema>`

describe('paths from the root of the document', () => {
	const list = (items: string, count: number) => `<list ${NS} count="${count}">${items}</list>`
	const failed = async (rules: ReturnType<typeof compileRules>, document: string) => {
		const result = await validate(rules, parse(document))
		return { failed: result.findings.map((finding) => `${finding.id} ${finding.location}`), unevaluated: result.unevaluated.map((entry) => entry.id) }
	}

	it('gives every rule the nodes of the document that is being checked, not of the one before', async () => {
		const rules = compileRules('root-paths', ROOT_PATH_RULES)
		const two = list('<item n="1" unit="kg" price="6"/><item n="2" unit="m" price="1"/>', 2)
		const three = list('<item n="1" unit="m" price="6"/><item n="2" unit="m" price="1"/><item n="3" price="1"/>', 2)
		expect(await failed(rules, two)).toEqual({ failed: [], unevaluated: [] })
		expect(await failed(rules, three)).toEqual({
			failed: ['R-1 /list/item[1]', 'R-2 /list/item[1]', 'R-1 /list/item[2]', 'R-2 /list/item[2]', 'R-2 /list/item[3]'],
			unevaluated: [],
		})
		expect(await failed(rules, two)).toEqual({ failed: [], unevaluated: [] })
		const result = await validate(rules, parse(three))
		expect(result.findings[1]!.message).toBe('The list has 3 items, not 2.')
	})

	it('takes a path out of an expression once, however often it is named, and leaves a path that uses a variable', () => {
		const rules = compileRules('root-paths', ROOT_PATH_RULES)
		const calls = (expression: string): number => {
			const ready = prepare(expression, rules, [], true)
			if (typeof ready === 'string') throw new Error('the expression was not parsed')
			return Array.from(ready.getElementsByTagNameNS('http://www.w3.org/2005/XQueryX', 'functionName')).filter(
				(name) => name.textContent === 'nodes',
			).length
		}
		expect(calls('count(//t:item) + count(//t:item) + count(/t:list/t:item/@unit)')).toBe(3)
		expect(rules.once.trees.length).toBe(2)
		expect(calls('exists(//t:item)')).toBe(1)
		expect(rules.once.trees.length).toBe(2)
		expect(calls('every $n in (1, 2) satisfies count(/t:list/t:item[xs:integer(@n) = $n]) = 1')).toBe(0)
		expect(calls('t:item/@unit')).toBe(0)
		// a path that gives values, not nodes, stays where it is
		expect(calls('sum(/t:list/t:item/xs:decimal(@price))')).toBe(0)
		expect(rules.once.trees.length).toBe(2)
	})

	it('answers as the expression as written does when a path cannot be evaluated', async () => {
		const rules = compileRules('root-paths', ROOT_PATH_RULES)
		// The second price is no number, so the path over the prices raises an error.
		const document = parse(list('<item n="1" unit="kg" price="6"/><item n="2" unit="kg" price="viel"/>', 2))
		const items = Array.from(document.documentElement.childNodes)
		const written = (test: string, item: number): boolean | string => {
			try {
				return engine.evaluateXPathToBoolean(prepare(test, rules, []), items[item - 1]!, null, null, {
					namespaceResolver: (prefix: string) => rules.namespaces[prefix] ?? null,
					language: engine.evaluateXPath.XQUERY_3_1_LANGUAGE,
				})
			} catch {
				return 'error'
			}
		}
		const result = await validate(rules, document)
		const outcome = (id: string, item: number): boolean | string => {
			const location = `/list/item[${item}]`
			if (result.unevaluated.some((entry) => entry.id === id && entry.location === location)) return 'error'
			return !result.findings.some((finding) => finding.id === id && finding.location === location)
		}
		const price = 'exists(/t:list/t:item[xs:decimal(@price) > 5])'
		for (const item of [1, 2]) {
			expect(outcome('R-1', item)).toBe(written("not(@unit) or /t:list/t:item/@unit = 'kg'", item))
			expect(outcome('R-4', item)).toBe(written(price, item))
			expect(outcome('R-5', item)).toBe(written(`@n = '1' or ${price}`, item))
		}
		// the path fails where it is asked for, and only there: the first item never asks
		expect([outcome('R-1', 1), outcome('R-4', 1), outcome('R-5', 1), outcome('R-5', 2)]).toEqual([true, 'error', true, 'error'])
	})
})

describe('the reader the engine gets for the document', () => {
	it('sorts a node into a bucket as the engine does', () => {
		const document = parse('<a xmlns:p="urn:p" x="1" p:y="2"><b>text<![CDATA[data]]></b><!--note--><?target value?><p:name/></a>')
		const root = document.documentElement
		const nodes: Node[] = [document, root, root.attributes[0]!, root.attributes[1]!]
		for (const element of [root, ...Array.from(root.getElementsByTagName('*'))]) nodes.push(...Array.from(element.childNodes))
		const buckets = ['type-1', 'type-2', 'type-3', 'type-4', 'type-7', 'type-8', 'type-9', 'type-1-or-type-2'] as const
		const names = ['name-a', 'name-b', 'name-x', 'name-y', 'name-name', 'name-', 'name', 'empty', 'name-ab'] as const
		expect(nodes.length).toBe(10)
		for (const node of nodes) {
			const expected = engine.getBucketsForNode(node as never)
			for (const bucket of [...buckets, ...names]) {
				expect(`${node.nodeName} ${bucket} ${inBucket(node, bucket)}`).toBe(`${node.nodeName} ${bucket} ${expected.includes(bucket)}`)
			}
		}
	})

	it('answers what the engine answers itself, for parents with few and with many children', () => {
		const many = Array.from({ length: 80 }, (_, index) => `<i n="${index}"/>text<!--c-->`).join('')
		const document = parse(`<a><few><i/>text<j/></few><many>${many}</many></a>`)
		const facade = createDomFacade()
		const base = engine.domFacade
		for (const parent of [document.documentElement, ...Array.from(document.getElementsByTagName('*'))]) {
			for (const bucket of [null, 'type-1', 'type-3', 'type-8', 'name-i', 'name-j', 'type-1-or-type-2'] as const) {
				const node = parent as never
				expect(facade.getChildNodes(node, bucket)).toEqual(base.getChildNodes(node, bucket))
				// asked twice: the second answer comes from what was kept
				expect(facade.getChildNodes(node, bucket)).toEqual(base.getChildNodes(node, bucket))
				expect(facade.getFirstChild(node, bucket)).toBe(base.getFirstChild(node, bucket))
				expect(facade.getLastChild(node, bucket)).toBe(base.getLastChild(node, bucket))
				expect(facade.getNextSibling(node, bucket)).toBe(base.getNextSibling(node, bucket))
				expect(facade.getPreviousSibling(node, bucket)).toBe(base.getPreviousSibling(node, bucket))
				expect(facade.getParentNode(node, bucket)).toBe(base.getParentNode(node, bucket))
			}
		}
		const attribute = document.getElementsByTagName('i')[1]!.attributes[0]! as never
		expect(facade.getParentNode(attribute)).toBe(base.getParentNode(attribute))
		expect(facade.getParentNode(attribute, 'name-i')).toBe(base.getParentNode(attribute, 'name-i'))
		expect(facade.getParentNode(attribute, 'type-3')).toBe(base.getParentNode(attribute, 'type-3'))
	})
})

describe('describeLocation', () => {
	it('numbers an element only where its name occurs more than once', () => {
		const document = parse('<a><b/><c><d x="1"/></c><b><e/></b></a>')
		expect(describeLocation(document.getElementsByTagName('e')[0]!)).toBe('/a/b[2]/e')
		expect(describeLocation(document.getElementsByTagName('d')[0]!)).toBe('/a/c/d')
		expect(describeLocation(document.getElementsByTagName('d')[0]!.attributes[0]!)).toBe('/a/c/d/@x')
	})
})

describe('applicableRuleSets', () => {
	const of = (text: string): Detection => detect(parse(text))
	const cii = (specification: string) => applicableRuleSets(of(ciiInvoice(specification)))

	it('applies EN 16931 to the standard itself and to what is built on it as compliant', () => {
		expect(cii('urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0')).toEqual(['en16931-cii'])
		expect(applicableRuleSets(of(ublInvoice('urn:cen.eu:en16931:2017')))).toEqual(['en16931-ubl'])
	})

	it('adds the rules of the ZUGFeRD and Factur-X profile, under its identifier of today or the older one', () => {
		// the plain standard in CII is the profile EN 16931, and BASIC is built on the standard
		expect(cii('urn:cen.eu:en16931:2017')).toEqual(['en16931-cii', 'facturx-en16931'])
		expect(cii('urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic')).toEqual(['en16931-cii', 'facturx-basic'])
		expect(cii('urn:cen.eu:en16931:2017#compliant#urn:zugferd.de:2p0:basic')).toEqual(['en16931-cii', 'facturx-basic'])
		// the profiles outside the standard have their own rules only
		expect(cii('urn:factur-x.eu:1p0:minimum')).toEqual(['facturx-minimum'])
		expect(cii('urn:zugferd.de:2p0:minimum')).toEqual(['facturx-minimum'])
		expect(cii('urn:factur-x.eu:1p0:basicwl')).toEqual(['facturx-basicwl'])
		expect(cii('urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended')).toEqual(['facturx-extended'])
		expect(cii('urn:cen.eu:en16931:2017#conformant#urn:zugferd.de:2p0:extended')).toEqual(['facturx-extended'])
		// written in another case it is still that profile; its rules then object to the spelling
		expect(cii('URN:FACTUR-X.EU:1P0:MINIMUM')).toEqual(['facturx-minimum'])
	})

	it('adds the XRechnung rules for XRechnung 3.0, with or without its extension', () => {
		expect(cii('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0')).toEqual(['en16931-cii', 'xrechnung-cii'])
		expect(
			cii('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0#conformant#urn:xeinkauf.de:kosit:extension:xrechnung_3.0'),
		).toEqual(['en16931-cii', 'xrechnung-cii'])
		expect(applicableRuleSets(of(pairedUblInvoice))).toEqual(['en16931-ubl', 'xrechnung-ubl'])
	})

	it('applies the rules of Peppol BIS 3 by the kind of document, and on top of the standard for an invoice', () => {
		const ubl = (root: string, customization: string) =>
			applicableRuleSets(of(ublDocument(root).replace('<cbc:ID>', `<cbc:CustomizationID>${customization}</cbc:CustomizationID><cbc:ID>`)))
		expect(applicableRuleSets(of(ublOrder()))).toEqual(['peppol-t01'])
		expect(ubl('OrderResponse', 'urn:fdc:peppol.eu:poacc:trns:order_response:3')).toEqual(['peppol-t76'])
		// the longer name is another kind of document, and what follows the version number does not matter
		expect(ubl('OrderResponse', 'urn:fdc:peppol.eu:poacc:trns:order_response_advanced:3')).toEqual(['peppol-t116'])
		expect(ubl('OrderResponse', 'urn:fdc:peppol.eu:poacc:trns:order_agreement:3:extended:urn:example')).toEqual(['peppol-t110'])
		expect(ubl('DespatchAdvice', 'urn:fdc:peppol.eu:poacc:trns:despatch_advice:3')).toEqual(['peppol-t16'])
		expect(ubl('Catalogue', 'urn:fdc:peppol.eu:poacc:trns:catalogue:3')).toEqual(['peppol-t19'])
		expect(ubl('ApplicationResponse', 'urn:fdc:peppol.eu:poacc:trns:invoice_response:3')).toEqual(['peppol-t111'])
		expect(ubl('Order', 'urn:fdc:peppol.eu:poacc:trns:order:31')).toEqual([])
		expect(ubl('Order', 'urn:fdc:peppol.eu:poacc:trns:telegram:3')).toEqual([])
		expect(applicableRuleSets(of(ublInvoice('urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0')))).toEqual(['en16931-ubl', 'peppol-billing'])
		// Peppol BIS Billing is written in UBL
		expect(cii('urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0')).toEqual(['en16931-cii'])
	})

	it('applies the rules of Order-X by profile and those of ZUGFeRD 1.0 to every profile', () => {
		expect(applicableRuleSets(of(crossIndustryOrder()))).toEqual(['orderx-basic'])
		expect(applicableRuleSets(of(crossIndustryOrder('urn:order-x.eu:1p0:comfort')))).toEqual(['orderx-comfort'])
		expect(applicableRuleSets(of(crossIndustryOrder('urn:order-x.eu:1p0:extended', '231')))).toEqual(['orderx-extended'])
		expect(applicableRuleSets(of(crossIndustryOrder('urn:order-x.eu:1p0:premium')))).toEqual([])
		expect(applicableRuleSets(of(zugferd1Invoice()))).toEqual(['zugferd-1'])
		expect(applicableRuleSets(of(zugferd1Invoice('urn:ferd:CrossIndustryDocument:invoice:1p0:extended')))).toEqual(['zugferd-1'])
	})

	it('has no rules for other versions, for an unknown profile and for other documents', () => {
		expect(cii('urn:cen.eu:en16931:2017#compliant#urn:xoev-de:kosit:standard:xrechnung_2.3')).toEqual(['en16931-cii'])
		expect(cii('urn:cen.eu:en16931:2026')).toEqual([])
		expect(cii('urn:factur-x.eu:1p0:premium')).toEqual([])
		expect(applicableRuleSets(of(ublDocument('Order')))).toEqual([])
		expect(applicableRuleSets(of(ublDocument('Reminder')))).toEqual([])
	})
})

// These run the published rule files in /rules. They take a few seconds.
describe('the published rules', { timeout: 120_000 }, () => {
	const run = async (text: string) => {
		const document = parse(text)
		return validateDocument(document, detect(document), new TextEncoder().encode(text), sourcesFromDisk)
	}
	const ids = (report: Awaited<ReturnType<typeof run>>) => report.findings.map((finding) => finding.id).sort()

	// The invented invoice of the tests breaks two rules: its attachment has a type the code list
	// does not allow, and it names no business process.
	const EXPECTED = ['BR-CL-24', 'PEPPOL-EN16931-R001']

	it('say the same about the same invoice in UBL and in CII', async () => {
		const ubl = await run(pairedUblInvoice)
		const cii = await run(pairedCiiInvoice)
		expect(ubl.ruleSets.map((set) => `${set.title} ${set.version}`)).toEqual(['EN 16931 1.3.17.1', 'XRechnung 3.0 2.6.0'])
		expect(ubl.ruleSets.map((set) => set.checks)).toEqual([982, 77])
		expect(cii.ruleSets.map((set) => set.id)).toEqual(['en16931-cii', 'xrechnung-cii'])
		expect(ids(ubl)).toEqual(EXPECTED)
		expect(ids(cii)).toEqual(EXPECTED)
		expect(ubl.unevaluated).toEqual([])
		expect(cii.unevaluated).toEqual([])
		expect(ubl.findings.find((finding) => finding.id === 'BR-CL-24')).toMatchObject({
			severity: 'fatal',
			message: '[BR-CL-24]-For Mime code in attribute use MIMEMediaType.',
			location: '/Invoice/cac:AdditionalDocumentReference/cac:Attachment/cbc:EmbeddedDocumentBinaryObject',
		})
	})

	const repaired = pairedUblInvoice
		.replace('mimeCode="text/plain" filename="nachweis.txt"', 'mimeCode="text/csv" filename="nachweis.csv"')
		.replace('<cbc:ID>R-2026-0815</cbc:ID>', '<cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID><cbc:ID>R-2026-0815</cbc:ID>')

	it('find nothing once those two are put right', async () => {
		const report = await run(repaired)
		expect(report.findings).toEqual([])
		expect(report.unevaluated).toEqual([])
	})

	it('find an invoice without number and a wrong amount due', async () => {
		expect(ids(await run(repaired.replace('<cbc:ID>R-2026-0815</cbc:ID>', '')))).toContain('BR-02')
		const wrongDue = repaired.replace('<cbc:PayableAmount currencyID="EUR">226.10</cbc:PayableAmount>', '<cbc:PayableAmount currencyID="EUR">226.11</cbc:PayableAmount>')
		expect(ids(await run(wrongDue))).toEqual(['BR-CO-16'])
	})

	it('check an IBAN with the rule of XRechnung, which needs the exact remainder', async () => {
		// German seller and buyer, SEPA credit transfer: the IBAN has to be valid
		const wrongIban = repaired.replace('DE02120300000000202051', 'DE02120300000000202052')
		const report = await run(wrongIban)
		expect(report.unevaluated).toEqual([])
		expect(report.findings.map((finding) => [finding.id, finding.severity])).toEqual([['BR-DE-19', 'warning']])
	})

	it('stop when the check is called off, as when the document is closed', async () => {
		const document = parse(pairedUblInvoice)
		const bytes = new TextEncoder().encode(pairedUblInvoice)
		await expect(validateDocument(document, detect(document), bytes, sourcesFromDisk, { cancelled: true })).rejects.toBeInstanceOf(Cancelled)
		// and not called off, it runs through
		expect((await validateDocument(document, detect(document), bytes, sourcesFromDisk, { cancelled: false })).ruleSets).toHaveLength(2)
	})

	it('give no report for a document they do not apply to', async () => {
		const report = await run(ublDocument('Reminder'))
		expect(report).toEqual({ schemas: [], ruleSets: [], findings: [], unevaluated: [], levels: null })
	})
})

// These read the validator configuration in /rules/kosit-validator-configuration and run the
// published rules. The configuration says how serious a broken rule is in an XRechnung.
describe('the levels of the validator configuration', { timeout: 120_000 }, () => {
	const XRECHNUNG = 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0'
	const run = async (text: string) => {
		const document = parse(text)
		return validateDocument(document, detect(document), new TextEncoder().encode(text), sourcesFromDisk)
	}
	const levelsOf = (report: Awaited<ReturnType<typeof run>>, id: string) =>
		[...new Set(report.findings.filter((finding) => finding.id === id).map((finding) => `${finding.severity} (${finding.publishedSeverity ?? 'same'})`))]

	// the invented invoice with its two findings put right, and with a unit code no code list has
	const clean = pairedUblInvoice
		.replace('mimeCode="text/plain" filename="nachweis.txt"', 'mimeCode="text/csv" filename="nachweis.csv"')
		.replace('<cbc:ID>R-2026-0815</cbc:ID>', '<cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID><cbc:ID>R-2026-0815</cbc:ID>')
	const strangeUnit = clean.replaceAll('unitCode="C62"', 'unitCode="QQQ"')

	it('reads the scenarios, the expression each is recognized by and the levels each sets', async () => {
		const { name, scenarios } = readConfiguration(await loadLevelsFromDisk())
		expect(name).toBe('Validator Configuration XRechnung 3.0.2')
		expect(scenarios.map((scenario) => scenario.name)).toEqual([
			'EN16931 XRechnung (UBL Invoice)',
			'EN16931 XRechnung Extension (UBL Invoice)',
			'EN16931 XRechnung CVD (UBL Invoice)',
			'EN16931 XRechnung (UBL CreditNote)',
			'EN16931 XRechnung CVD (UBL CreditNote)',
			'EN16931 XRechnung (CII)',
			'EN16931 XRechnung Extension (CII)',
			'EN16931 XRechnung CVD (CII)',
			'EN16931 (UBL Invoice)',
			'EN16931 (UBL CreditNote)',
			'EN16931 (CII)',
		])
		const levels = (scenario: string) => Object.fromEntries(scenarios.find((entry) => entry.name === scenario)!.levels)
		expect(levels('EN16931 XRechnung (UBL Invoice)')).toEqual({ 'BR-CL-23': 'warning', 'BR-CL-21': 'warning', 'UBL-CR-646': 'fatal' })
		expect(levels('EN16931 XRechnung Extension (UBL Invoice)')).toMatchObject({ 'BR-CL-10': 'information', 'BR-CO-16': 'information', 'UBL-CR-646': 'information' })
		expect(levels('EN16931 XRechnung CVD (CII)')).toMatchObject({ 'BR-CL-13': 'information', 'CII-SR-465': 'fatal', 'CII-SR-475': 'information' })
		expect(levels('EN16931 (CII)')).toEqual({})
		expect(scenarios[0]).toMatchObject({
			match: `exists(/invoice:Invoice/cbc:CustomizationID[ . = '${XRECHNUNG}'])`,
			namespaces: { invoice: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2' },
		})
	})

	it('sorts a document into the scenario whose expression is true for it', async () => {
		const configuration = readConfiguration(await loadLevelsFromDisk())
		const scenario = (text: string) => scenarioOf(configuration, parse(text))?.name ?? null
		expect(scenario(pairedUblInvoice)).toBe('EN16931 XRechnung (UBL Invoice)')
		expect(scenario(pairedCiiInvoice)).toBe('EN16931 XRechnung (CII)')
		expect(scenario(pairedUblInvoice.replace(XRECHNUNG, `${XRECHNUNG}#conformant#urn:xeinkauf.de:kosit:extension:xrechnung_3.0`))).toBe(
			'EN16931 XRechnung Extension (UBL Invoice)',
		)
		expect(scenario(pairedCiiInvoice.replace(XRECHNUNG, `${XRECHNUNG}#compliant#urn:xeinkauf.de:kosit:xrechnung:cvd_0.9`))).toBe('EN16931 XRechnung CVD (CII)')
		expect(scenario(pairedUblInvoice.replace(XRECHNUNG, 'urn:cen.eu:en16931:2017'))).toBe('EN16931 (UBL Invoice)')
		expect(scenario(ciiInvoice('urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic'))).toBeNull()
		expect(scenario(ublOrder())).toBeNull()
	})

	it('shows a unit code outside the code list as a warning in an XRechnung, and as the error the rule file makes it elsewhere', async () => {
		const xrechnung = await run(strangeUnit)
		expect(levelsOf(xrechnung, 'BR-CL-23')).toEqual(['warning (fatal)'])
		expect(xrechnung.findings.filter((finding) => finding.id === 'BR-CL-23').length).toBeGreaterThan(0)
		expect(xrechnung.levels).toEqual({
			product: 'XRechnung 3.0.2',
			release: '2026-08-31',
			scenario: 'EN16931 XRechnung (UBL Invoice)',
			changed: xrechnung.findings.filter((finding) => finding.id === 'BR-CL-23').length,
		})
		expect(summarize(xrechnung.findings)).toEqual({ fatal: 0, warning: 1, information: 0 })
		expect(groupFindings(xrechnung.findings)[0]).toMatchObject({ id: 'BR-CL-23', severity: 'warning', publishedSeverity: 'fatal' })

		// the same invoice as plain EN 16931: no levels are set for it
		const plain = await run(strangeUnit.replace(XRECHNUNG, 'urn:cen.eu:en16931:2017'))
		expect(levelsOf(plain, 'BR-CL-23')).toEqual(['fatal (same)'])
		expect(plain.levels).toBeNull()
	})

	it('shows lines within lines as an error in an XRechnung, where the rule file has a warning', async () => {
		const nested = clean.replace('</cac:InvoiceLine>', '<cac:SubInvoiceLine><cbc:ID>1.1</cbc:ID></cac:SubInvoiceLine></cac:InvoiceLine>')
		expect(levelsOf(await run(nested), 'UBL-CR-646')).toEqual(['fatal (warning)'])
		expect(levelsOf(await run(nested.replace(XRECHNUNG, 'urn:cen.eu:en16931:2017')), 'UBL-CR-646')).toEqual(['warning (same)'])
		// in the extension they are allowed and only noted
		const extension = await run(nested.replace(XRECHNUNG, `${XRECHNUNG}#conformant#urn:xeinkauf.de:kosit:extension:xrechnung_3.0`))
		expect(levelsOf(extension, 'UBL-CR-646')).toEqual(['information (warning)'])
		expect(extension.levels?.scenario).toBe('EN16931 XRechnung Extension (UBL Invoice)')
	})

	it('names the configuration for an XRechnung without findings too, and leaves a finding it sets no level for as it is', async () => {
		const report = await run(pairedUblInvoice)
		expect(report.levels).toMatchObject({ scenario: 'EN16931 XRechnung (UBL Invoice)', changed: 0 })
		expect(levelsOf(report, 'BR-CL-24')).toEqual(['fatal (same)'])
		expect((await run(clean)).levels).toMatchObject({ changed: 0 })
	})
})

// These run libxml2 on the schema files in /rules/schemas.
describe('the XML schema check', { timeout: 120_000 }, () => {
	const run = async (text: string) => {
		const document = parse(text)
		const report = await validateDocument(document, detect(document), new TextEncoder().encode(text), sourcesFromDisk)
		return report.schemas[0]
	}

	it('finds the invented invoice valid in UBL and in CII', async () => {
		expect(await run(pairedUblInvoice)).toEqual({ id: 'ubl-2.1', title: 'UBL 2.1', findings: [] })
		expect(await run(pairedCiiInvoice)).toEqual({ id: 'cii-d16b', title: 'UN/CEFACT CII D16B', findings: [] })
	})

	it('names the line and the element of a value in the wrong form', async () => {
		const schema = await run(pairedUblInvoice.replace('<cbc:IssueDate>2026-12-01</cbc:IssueDate>', '<cbc:IssueDate>01.12.2026</cbc:IssueDate>'))
		expect(schema?.findings).toEqual([
			{ line: 5, message: "Element 'cbc:IssueDate': '01.12.2026' is not a valid value of the atomic type 'xs:date'." },
		])
	})

	it('finds an element that stands where the schema does not allow it', async () => {
		// the due date belongs before the type code, not after the currency
		const moved = pairedUblInvoice
			.replace('<cbc:DueDate>2026-12-31</cbc:DueDate>', '')
			.replace('<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>', '<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode><cbc:DueDate>2026-12-31</cbc:DueDate>')
		const findings = (await run(moved))?.findings ?? []
		expect(findings).toHaveLength(1)
		expect(findings[0]?.message).toContain("Element 'cbc:DueDate': This element is not expected. Expected is one of ( cbc:")
	})

	it('finds an unknown element in a Cross Industry Invoice, with prefixes in place of namespaces', async () => {
		const schema = await run(pairedCiiInvoice.replace('<ram:TypeCode>380</ram:TypeCode>', '<ram:TypeCode>380</ram:TypeCode><ram:Colour>blue</ram:Colour>'))
		expect(schema?.findings).toHaveLength(1)
		expect(schema?.findings[0]?.message).toContain("Element 'ram:Colour': This element is not expected.")
		expect(schema?.findings[0]?.message).not.toContain('urn:')
	})

	it('goes with the rules: the schema of the standard, that of the ZUGFeRD profile, both or none', () => {
		const of = (text: string) => applicableSchemas(detect(parse(text)))
		expect(of(pairedUblInvoice)).toEqual(['ubl-2.1'])
		expect(of(pairedCiiInvoice)).toEqual(['cii-d16b'])
		expect(of(ciiInvoice('urn:cen.eu:en16931:2017'))).toEqual(['cii-d16b', 'facturx-en16931'])
		expect(of(ciiInvoice('urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic'))).toEqual(['cii-d16b', 'facturx-basic'])
		expect(of(ciiInvoice('urn:factur-x.eu:1p0:minimum'))).toEqual(['facturx-minimum'])
		expect(of(ciiInvoice('urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended'))).toEqual(['facturx-extended'])
		// Peppol names the version of UBL for each kind of document
		expect(of(ublOrder())).toEqual(['ubl-2.1'])
		expect(of(orderCancellation)).toEqual(['ubl-2.3'])
		expect(of(orderX)).toEqual(['orderx-comfort'])
		expect(of(zugferd1Invoice())).toEqual(['zugferd-1'])
		expect(of(ublDocument('Reminder'))).toEqual([])
	})
})

// The rules of ZUGFeRD and Factur-X keep their code lists in a file beside them and look values
// up there with document(), which the engine does not have (lookups.ts).
const LOOKUP_RULES = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2">
	<ns prefix="t" uri="urn:test"/>
	<pattern>
		<rule context="/t:list/t:item">
			<let name="code" value="."/>
			<let name="unit" value="@unit"/>
			<assert id="L-1" test="string-length($code)=0 or document('codes.xml')/codedb/cl[@id=2]/enumeration[@value=$code]">Value <value-of select="$code"/> is not allowed.</assert>
			<assert id="L-2" test="string-length($unit)=0 or document('codes.xml')/codedb/cl[@id=7]/enumeration[@value=$unit]">Unit not allowed.</assert>
			<assert id="L-3" test="count(document('codes.xml')/codedb/cl[@id=2]/enumeration[@value=$code]) &lt; 2">Listed twice.</assert>
			<assert id="L-4" test="string-length($code)=0 or document('codes.xml')/codedb/cl[@id='02']/enumeration[@value=$code]">No list has the number 02 as text.</assert>
		</rule>
	</pattern>
</schema>`

const LOOKUP_CODES = `<codedb>
	<cl id="1"><enumeration value="XXX"/></cl>
	<cl id="2"><enumeration value="EUR"/><enumeration value="USD"/><enumeration value="USD"/></cl>
	<cl id="7"><enumeration value="C62"/></cl>
</codedb>`

describe('values looked up in a file beside the rules', () => {
	const lookup = "document('codes.xml')/codedb/cl[@id=2]/enumeration[@value=$code]"

	it('finds a value in the list the rule names, and only there', async () => {
		const rules = compileRules('lookups', LOOKUP_RULES, {}, { 'codes.xml': LOOKUP_CODES })
		const document = parse(`<list ${NS}><item unit="C62">EUR</item><item>XXX</item><item unit="Stk">USD</item><item/></list>`)
		const result = await validate(rules, document)
		expect(result.unevaluated).toEqual([])
		expect(result.findings.map((finding) => `${finding.id} ${finding.location}`)).toEqual([
			// "@id=2" compares numbers, "@id='02'" text: no list is written that way
			'L-4 /list/item[1]',
			// XXX is in list 1, not in list 2
			'L-1 /list/item[2]',
			'L-4 /list/item[2]',
			'L-2 /list/item[3]',
			// counted as a path, where the list is not asked as a table
			'L-3 /list/item[3]',
			'L-4 /list/item[3]',
		])
		expect(result.findings[1]?.message).toBe('Value XXX is not allowed.')
	})

	it('asks a table where the lookup is one side of "or", and walks the file anywhere else', () => {
		const given = (): boolean => true
		expect(useGivenDocuments(`string-length($code)=0 or ${lookup}`, 'set', given)).toBe(
			"string-length($code)=0 or eivlookup:listed('set/codes.xml', 'codedb', 'cl', 'id', '#2', 'enumeration', 'value', $code)",
		)
		expect(useGivenDocuments(`count(${lookup}) = 1`, 'set', given)).toBe(
			"count(eivlookup:document('set/codes.xml')/codedb/cl[@id=2]/enumeration[@value=$code]) = 1",
		)
		expect(useGivenDocuments(`${lookup}/@name = 'Euro'`, 'set', given)).toBe(
			"eivlookup:document('set/codes.xml')/codedb/cl[@id=2]/enumeration[@value=$code]/@name = 'Euro'",
		)
		expect(useGivenDocuments('count(cac:DocumentReference) = 1', 'set', given)).toBe('count(cac:DocumentReference) = 1')
	})

	it('refuses a file that was not given and a call it cannot follow', () => {
		expect(() => compileRules('lookups-without', LOOKUP_RULES)).toThrow('Rule set lookups-without looks values up in codes.xml, which was not given')
		expect(() => useGivenDocuments('document($address)/codedb', 'set', () => true)).toThrow('in a way that is not supported')
	})
})

// These run the rule files and schemas of ZUGFeRD and Factur-X in /rules on invented invoices.
describe('the rules of the ZUGFeRD and Factur-X profiles', { timeout: 120_000 }, () => {
	const run = async (text: string) => {
		const document = parse(text)
		const report = await validateDocument(document, detect(document), new TextEncoder().encode(text), sourcesFromDisk)
		return {
			schemas: report.schemas.map((schema) => `${schema.id}: ${schema.findings.length}`),
			sets: report.ruleSets.map((set) => `${set.id}: ${set.checks}`),
			findings: report.findings.map((finding) => `${finding.severity} ${finding.id} (${finding.ruleSet})`),
			messages: report.findings.map((finding) => finding.message),
			schemaMessages: report.schemas.flatMap((schema) => schema.findings.map((finding) => `${schema.id} line ${finding.line}: ${finding.message}`)),
			unevaluated: report.unevaluated.length,
		}
	}
	const sample = en16931Invoice
	const extended = extendedInvoice

	it('find nothing in an invented invoice of each profile', async () => {
		const clean = { findings: [], messages: [], schemaMessages: [], unevaluated: 0 }
		expect(await run(minimumInvoice)).toEqual({ ...clean, schemas: ['facturx-minimum: 0'], sets: ['facturx-minimum: 67'] })
		expect(await run(basicWlInvoice)).toEqual({ ...clean, schemas: ['facturx-basicwl: 0'], sets: ['facturx-basicwl: 337'] })
		expect(await run(basicInvoice)).toEqual({
			...clean,
			schemas: ['cii-d16b: 0', 'facturx-basic: 0'],
			sets: ['en16931-cii: 810', 'facturx-basic: 473'],
		})
		expect(await run(sample)).toEqual({
			...clean,
			schemas: ['cii-d16b: 0', 'facturx-en16931: 0'],
			sets: ['en16931-cii: 810', 'facturx-en16931: 629'],
		})
		expect(await run(extended)).toEqual({ ...clean, schemas: ['facturx-extended: 0'], sets: ['facturx-extended: 1554'] })
		// the identifier ZUGFeRD 2.0 gave the profile
		expect((await run(extended.replace('urn:factur-x.eu:1p0:extended', 'urn:zugferd.de:2p0:extended'))).findings).toEqual([])
	})

	it('look a code up in the code list of the profile', async () => {
		const report = await run(minimumInvoice.replace('<ram:InvoiceCurrencyCode>EUR', '<ram:InvoiceCurrencyCode>EUX'))
		expect(report.unevaluated).toBe(0)
		expect(report.messages[0]).toBe("Value of 'ram:InvoiceCurrencyCode' is not allowed.")
		expect(report.findings[0]).toMatch(/^fatal FX-SCH-A-\d+ \(facturx-minimum\)$/)
		const unit = await run(basicInvoice.replace('unitCode="HUR"', 'unitCode="Std"'))
		// the standard and the profile each have a rule of their own about the unit
		expect(unit.findings).toEqual(['fatal BR-CL-23 (en16931-cii)', expect.stringMatching(/^fatal FX-SCH-A-\d+ \(facturx-basic\)$/)])
		expect(unit.messages[1]).toBe("Value of '@unitCode' is not allowed.")
	})

	it('measure against the schema of the profile, which is narrower than that of the syntax', async () => {
		// a postcode is part of BASIC WL and of the Cross Industry Invoice, not of MINIMUM
		const report = await run(minimumInvoice.replace('<ram:CountryID>DE</ram:CountryID>', '<ram:PostcodeCode>12345</ram:PostcodeCode><ram:CountryID>DE</ram:CountryID>'))
		expect(report.schemaMessages).toEqual(["facturx-minimum line 15: Element 'ram:PostcodeCode': This element is not expected. Expected is ( ram:CountryID )."])
	})

	it('report once what the standard and the profile both say about the same place', async () => {
		const report = await run(basicInvoice.replace('<ram:LineTotalAmount>190.00</ram:LineTotalAmount>', ''))
		// BR-12, BR-CO-10 and BR-CO-13 are in both rule files
		expect(report.findings).toEqual([
			'fatal BR-12 (en16931-cii)',
			'fatal BR-CO-10 (en16931-cii)',
			'fatal BR-CO-13 (en16931-cii)',
			expect.stringMatching(/^fatal FX-SCH-A-\d+ \(facturx-basic\)$/),
		])
		expect(report.messages[3]).toBe("Element 'ram:LineTotalAmount' must occur exactly 1 times.")
		// the sum of the lines may be left out of a Cross Industry Invoice, not out of the profile
		expect(report.schemas).toEqual(['cii-d16b: 0', 'facturx-basic: 1'])
	})

	it('check the amounts of an EXTENDED invoice with the rules that profile has for them', async () => {
		const report = await run(extended.replace('<ram:GrandTotalAmount>226.10', '<ram:GrandTotalAmount>227.10'))
		expect(report.findings).toEqual(['fatal BR-FXEXT-CO-15 (facturx-extended)', 'fatal BR-FXEXT-CO-16 (facturx-extended)'])
	})
})

// The rules of Peppol write their code lists out and ask whether a code is among them. That
// question is answered from a table (lookups.ts).
const LIST_RULES = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" queryBinding="xslt2">
	<ns prefix="t" uri="urn:test"/>
	<let name="clUnits" value="tokenize('C62 HUR DAY', '\\s')"/>
	<let name="clOther" value="tokenize(/t:list/@units, '\\s')"/>
	<pattern>
		<rule context="t:item">
			<assert id="W-1" test="not(@unit) or (some $code in $clUnits satisfies $code = @unit)">The unit is not in the list.</assert>
			<assert id="W-2" test="some $code in tokenize('EUR USD', '\\s') satisfies normalize-space(text()) = $code">The currency is not in the list.</assert>
			<assert id="W-3" test="not(@unit) or (some $code in $clOther satisfies $code = @unit)">The unit is not in the list of the document.</assert>
			<assert id="W-4" test="count($clUnits) = 3">The list has not three codes.</assert>
		</rule>
	</pattern>
</schema>`

describe('code lists that a rule file writes out', () => {
	it('answers from a table what the walk through the list would answer', async () => {
		const document = parse(`<list ${NS} units="C62 KGM"><item unit="C62">EUR</item><item unit="KGM"> USD </item><item unit="c62">GBP</item><item>EUR</item><item unit="">EUR</item></list>`)
		const result = await validate(compileRules('lists', LIST_RULES), document)
		expect(result.unevaluated).toEqual([])
		expect(result.findings.map((finding) => `${finding.id} ${finding.location}`)).toEqual([
			// KGM is in the list of the document, not in the one written out
			'W-1 /list/item[2]',
			// the codes are compared as they stand: not "c62" for "C62"
			'W-1 /list/item[3]',
			'W-2 /list/item[3]',
			'W-3 /list/item[3]',
			// an empty unit is a unit, and in no list
			'W-1 /list/item[5]',
			'W-3 /list/item[5]',
		])
	})

	it('turns only the question that has exactly that shape into one to a table', () => {
		const lists = new Map([['clUnits', 'C62 HUR']])
		expect(useWrittenLists('not(@unit) or (some $code in $clUnits satisfies $code = @unit)', 'set-a', lists)).toBe(
			"not(@unit) or (eivlookup:among('set-a', 0, @unit))",
		)
		expect(useWrittenLists("some $c in tokenize('EUR USD', '\\s') satisfies normalize-space(text()) = $c", 'set-a', lists)).toBe(
			"eivlookup:among('set-a', 1, normalize-space(text()))",
		)
		// the same list again is the same table
		expect(useWrittenLists('(some $code in $clUnits satisfies $code = normalize-space(.))', 'set-a', lists)).toBe(
			"(eivlookup:among('set-a', 0, normalize-space(.)))",
		)
		// a variable that is no written list, a value that is more than an attribute or the text, and
		// a test that goes on after the comparison stay as they are
		for (const untouched of [
			'some $code in $clOther satisfies $code = @unit',
			'some $code in $clUnits satisfies $code = substring(@unit, 1, 3)',
			'some $code in $clUnits satisfies $code = @unit or @free',
			'some $code in $clUnits satisfies starts-with(@unit, $code)',
			'every $code in $clUnits satisfies $code = @unit',
		]) {
			expect(useWrittenLists(untouched, 'set-a', lists)).toBe(untouched)
		}
	})
})

// A key is an index of XSLT: the rules of Peppol use one to ask whether a line number occurs
// once (keys.ts).
const KEY_RULES = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" queryBinding="xslt2">
	<ns prefix="t" uri="urn:test"/>
	<xsl:key name="k_line" match="t:line" use="t:id"/>
	<xsl:key name="k_tag" match="t:line | t:note" use="@tag"/>
	<pattern>
		<rule context="t:line">
			<assert id="K-1" test="count(key('k_line', t:id)) = 1">The line number <value-of select="t:id"/> occurs <value-of select="count(key('k_line', t:id))"/> times.</assert>
			<assert id="K-2" test="not(@tag) or count(key('k_tag', @tag)) = 1">The tag is used more than once.</assert>
			<assert id="K-3" test="count(key('k_line', ('1', '3'))) = 3">The lines 1 and 3 are not three.</assert>
		</rule>
	</pattern>
</schema>`

describe('keys', () => {
	it('answers key() from an index of the document, by any of the values asked for', async () => {
		const document = parse(
			`<list ${NS}><line tag="a"><id>1</id></line><line><id>2</id></line><line tag="b"><id>1</id></line><note tag="b"/><line><id>3</id></line></list>`,
		)
		const result = await validate(compileRules('keys', KEY_RULES), document)
		expect(result.unevaluated).toEqual([])
		expect(result.findings.map((finding) => `${finding.id} ${finding.location}: ${finding.message}`)).toEqual([
			'K-1 /list/line[1]: The line number 1 occurs 2 times.',
			'K-1 /list/line[3]: The line number 1 occurs 2 times.',
			// a key over two kinds of element: the note shares the tag of the third line
			'K-2 /list/line[3]: The tag is used more than once.',
		])
	})

	it('turns key() into a call the engine knows, also inside the value of another', () => {
		const keys = [
			{ name: 'k_line', match: 't:line', use: 't:id' },
			{ name: 'k_tag', match: 't:line', use: '@tag' },
		]
		expect(useKeys("count(key('k_line', t:id)) = 1", keys, 'set')).toBe('count(eivkey:nodes(0, t:id)) = 1')
		expect(useKeys('key("k_tag", concat(@a, \')\'))/t:id', keys, 'set')).toBe("eivkey:nodes(1, concat(@a, ')'))/t:id")
		expect(useKeys("key('k_line', key('k_tag', @tag)/t:id)", keys, 'set')).toBe('eivkey:nodes(0, eivkey:nodes(1, @tag)/t:id)')
		expect(useKeys('count(t:monkey(1))', keys, 'set')).toBe('count(t:monkey(1))')
	})

	it('refuses a key the rule file does not declare', () => {
		expect(() => compileRules('keys-without', KEY_RULES.replace('<xsl:key name="k_tag" match="t:line | t:note" use="@tag"/>', ''))).toThrow(
			'Rule set keys-without asks for the key k_tag, which it does not declare',
		)
		expect(() => useKeys('key($name, 1)', [], 'set')).toThrow('in a way that is not supported')
	})
})

// The engine takes any text of the form of a date for a date. The rules ask "castable as
// xs:date" to find the ones that are none (repairs.ts).
describe('dates that do not exist', () => {
	const DATE_RULES = `<?xml version="1.0" encoding="UTF-8"?>
<schema xmlns="http://purl.oclc.org/dsdl/schematron" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:u="utils" queryBinding="xslt2">
	<ns prefix="t" uri="urn:test"/>
	<ns prefix="u" uri="utils"/>
	<xsl:function name="u:day" as="xs:string">
		<xsl:param name="node"/>
		<xsl:sequence select="string($node/t:day)"/>
	</xsl:function>
	<pattern>
		<rule context="t:date">
			<assert id="D-1" test="(string(.) castable as xs:date) and (string-length(.) = 10)">A date must be formatted YYYY-MM-DD.</assert>
			<assert id="D-2" test="not(@until) or xs:date(@until) &gt;= xs:date('2026-01-01')">The end is before 2026.</assert>
		</rule>
		<rule context="t:wrapped">
			<assert id="D-3" test="u:day(.) castable as xs:date">The day inside is no date.</assert>
		</rule>
	</pattern>
</schema>`

	it('are no dates, though they have the form of one', async () => {
		const document = parse(
			`<list ${NS}><date>2026-09-30</date><date>2026-09-31</date><date>2024-02-29</date><date>2026-02-29</date><date>2026-13-01</date><date>30.09.2026</date></list>`,
		)
		const result = await validate(compileRules('dates', DATE_RULES), document)
		expect(result.unevaluated).toEqual([])
		expect(result.findings.map((finding) => finding.location)).toEqual(['/list/date[2]', '/list/date[4]', '/list/date[5]', '/list/date[6]'])
	})

	it('cannot be compared: the rule counts as not evaluated, as with any value that is none', async () => {
		const document = parse(`<list ${NS}><date until="2026-06-30">2026-01-01</date><date until="2025-06-30">2026-01-01</date><date until="2026-06-31">2026-01-01</date></list>`)
		const result = await validate(compileRules('dates', DATE_RULES), document)
		expect(result.findings.map((finding) => `${finding.id} ${finding.location}`)).toEqual(['D-2 /list/date[2]'])
		expect(result.unevaluated.map((entry) => `${entry.id} ${entry.location}`)).toEqual(['D-2 /list/date[3]'])
		expect(result.unevaluated[0]?.reason).toContain('is not a day of the calendar')
	})

	it('know the lengths of the months and the leap years', () => {
		expect(['2026-01-31', '2026-04-30', '2024-02-29', '2000-02-29', '2026-12-31T23:59:59', 'no date at all', ''].map(dayExists)).toEqual(Array(7).fill(true))
		expect(['2026-04-31', '2026-02-29', '1900-02-29', '2026-02-30', '2026-00-10', '2026-13-01', '2026-06-31T10:00:00'].map(dayExists)).toEqual(Array(7).fill(false))
	})

	it('a helper function may look into the document with the prefixes of the rule file', async () => {
		const document = parse(`<list ${NS}><wrapped><day>2026-09-30</day></wrapped><wrapped><day>2026-09-31</day></wrapped></list>`)
		const result = await validate(compileRules('dates', DATE_RULES), document)
		expect(result.unevaluated).toEqual([])
		expect(result.findings.map((finding) => `${finding.id} ${finding.location}`)).toEqual(['D-3 /list/wrapped[2]'])
	})
})

// These run the rule files and schemas of Peppol, Order-X and ZUGFeRD 1.0 in /rules on invented
// documents.
describe('the rules of Peppol, Order-X and ZUGFeRD 1.0', { timeout: 120_000 }, () => {
	const run = async (text: string) => {
		const document = parse(text)
		const report = await validateDocument(document, detect(document), new TextEncoder().encode(text), sourcesFromDisk)
		return {
			schemas: report.schemas.map((schema) => `${schema.id}: ${schema.findings.length}`),
			sets: report.ruleSets.map((set) => `${set.title} ${set.version}: ${set.checks}`),
			findings: report.findings.map((finding) => `${finding.severity} ${finding.id} ${finding.location}`),
			messages: report.findings.map((finding) => finding.message),
			unevaluated: report.unevaluated.length,
			report,
		}
	}
	// what an order has that Peppol's order does not know: the seller's VAT number and the VAT by rate
	const OUTSIDE = ['fatal PEPPOL-T01-B07204 /Order/cac:SellerSupplierParty/cac:Party/cac:PartyTaxScheme', 'fatal PEPPOL-T01-B21702 /Order/cac:TaxTotal/cac:TaxSubtotal']

	it('check a Peppol order: the schema, and the rules with the elements Peppol leaves out of an order', async () => {
		const order = await run(fullUblOrder)
		expect(order.schemas).toEqual(['ubl-2.1: 0'])
		expect(order.sets).toEqual(['Peppol BIS 3 Order 3.0.17: 330'])
		expect(order.findings).toEqual(OUTSIDE)
		expect(order.messages[0]).toBe('Document MUST NOT contain elements not part of the data model.')
		expect(order.unevaluated).toBe(0)
	})

	it('find a line number that occurs twice, with the key of the rule file', async () => {
		const order = await run(fullUblOrder.replace('<cbc:ID>2</cbc:ID>', '<cbc:ID>1</cbc:ID>'))
		expect(order.findings).toEqual([...OUTSIDE, 'fatal PEPPOL-T01-R001 /Order/cac:OrderLine[1]/cac:LineItem', 'fatal PEPPOL-T01-R001 /Order/cac:OrderLine[2]/cac:LineItem'])
	})

	it('find a currency in the totals that is not the order\'s, and a date that does not exist', async () => {
		const currency = await run(fullUblOrder.replace('<cbc:PayableAmount currencyID="EUR">', '<cbc:PayableAmount currencyID="USD">'))
		expect(currency.findings).toEqual([...OUTSIDE, 'fatal PEPPOL-T01-R003 /Order/cac:AnticipatedMonetaryTotal/cbc:PayableAmount'])
		const date = await run(fullUblOrder.replace('<cbc:IssueDate>2026-12-01</cbc:IssueDate>', '<cbc:IssueDate>2026-11-31</cbc:IssueDate>'))
		expect(date.findings).toEqual(['fatal PEPPOL-COMMON-R030 /Order/cbc:IssueDate', ...OUTSIDE])
		// the schema says the same in its own words
		expect(date.report.schemas[0]?.findings.map((finding) => finding.message)).toEqual(["Element 'cbc:IssueDate': '2026-11-31' is not a valid value of the atomic type 'xs:date'."])
	})

	it('check the other documents of Peppol, each against the version of UBL that Peppol names for it', async () => {
		expect(await run(catalogue)).toMatchObject({ schemas: ['ubl-2.1: 0'], sets: ['Peppol BIS 3 Catalogue 3.0.17: 236'], findings: [], unevaluated: 0 })
		expect(await run(orderResponse)).toMatchObject({ schemas: ['ubl-2.1: 0'], sets: ['Peppol BIS 3 Order Response 3.0.17: 124'], findings: [], unevaluated: 0 })
		const cancellation = await run(orderCancellation)
		expect(cancellation.schemas).toEqual(['ubl-2.3: 0'])
		expect(cancellation.sets).toEqual(['Peppol BIS 3 Order Cancellation 3.0.17: 108'])
		expect(cancellation.messages).toEqual([
			"Element 'cbc:ProfileID' MUST be provided.",
			"Element 'cbc:EndpointID' MUST be provided.",
			"Element 'cbc:EndpointID' MUST be provided.",
			"Element 'cac:PostalAddress' MUST be provided.",
		])
	})

	it('check a Peppol invoice with the rules of the standard and those of Peppol', async () => {
		const invoice = await run(
			pairedUblInvoice.replace(
				'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
				'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0',
			),
		)
		expect(invoice.schemas).toEqual(['ubl-2.1: 0'])
		expect(invoice.sets).toEqual(['EN 16931 1.3.17.1: 982', 'Peppol BIS Billing 3.0 3.0.22: 165'])
		expect([...new Set(invoice.report.findings.map((finding) => `${finding.id} (${finding.ruleSet})`))]).toEqual([
			'BR-CL-24 (en16931-ubl)',
			'PEPPOL-EN16931-R001 (peppol-billing)',
			'PEPPOL-EN16931-R007 (peppol-billing)',
			'PEPPOL-EN16931-CL001 (peppol-billing)',
			'PEPPOL-EN16931-CL008 (peppol-billing)',
		])
		expect(invoice.unevaluated).toBe(0)
	})

	it('check an Order-X order, whose rules have no numbers and are known by their wording', async () => {
		const order = await run(orderX)
		expect(order.schemas).toEqual(['orderx-comfort: 0'])
		expect(order.sets).toEqual(['Order-X COMFORT 1.0: 124'])
		expect(order.findings).toEqual(['fatal  /rsm:SCRDMCCBDACIOMessageStructure/rsm:SupplyChainTradeTransaction/ram:ApplicableHeaderTradeDelivery/ram:ShipToTradeParty'])
		expect(order.messages).toEqual(["Element 'ram:PostalTradeAddress' must occur exactly 1 times."])
		expect(groupFindings(order.report.findings).map((group) => [group.id, group.message, group.locations.length])).toEqual([
			['', "Element 'ram:PostalTradeAddress' must occur exactly 1 times.", 1],
		])
	})

	it('check a ZUGFeRD 1.0 invoice with the one rule file for all its profiles', async () => {
		const invoice = await run(zugferd1Invoice())
		expect(invoice.schemas).toEqual(['zugferd-1: 1'])
		expect(invoice.report.schemas[0]?.findings[0]?.message).toBe(
			"Element 'rsm:CrossIndustryDocument': Missing child element(s). Expected is ( rsm:SpecifiedSupplyChainTradeTransaction ).",
		)
		expect(invoice.sets).toEqual(['ZUGFeRD 1.0 1.0: 4235'])
		expect(invoice.messages).toEqual(["Element 'ram:Name' must occur exactly 1 times.", "Element 'ram:IssueDateTime' must occur exactly 1 times."])
		// two rules without a number at one place are two findings, each under its wording
		expect(groupFindings(invoice.report.findings)).toHaveLength(2)
	})
})

describe('the view of a report', () => {
	const finding = (id: string, severity: 'fatal' | 'warning' | 'information', location: string) => ({
		ruleSet: 'en16931-ubl',
		id,
		severity,
		message: `[${id}] text`,
		location,
	})
	const findings = [
		finding('W-1', 'warning', '/a/b[1]'),
		finding('E-2', 'fatal', '/a'),
		finding('W-1', 'warning', '/a/b[2]'),
		finding('N-1', 'information', '/a'),
		finding('E-1', 'fatal', '/a/c'),
	]

	it('puts errors first and gathers the places where the same rule failed', () => {
		expect(groupFindings(findings).map((group) => [group.id, group.severity, group.locations])).toEqual([
			['E-1', 'fatal', ['/a/c']],
			['E-2', 'fatal', ['/a']],
			['W-1', 'warning', ['/a/b[1]', '/a/b[2]']],
			['N-1', 'information', ['/a']],
		])
	})

	it('gives the tab of the check one number: errors and warnings together, each rule once, notes left out', () => {
		const report = {
			schemas: [{ id: 'ubl-2.1' as const, title: 'UBL 2.1', findings: [{ line: 1, message: 'a' }, { line: 2, message: 'b' }] }],
			ruleSets: [],
			findings,
			unevaluated: [],
			levels: null,
		}
		// 2 breaches of the schema, 2 rules broken as errors, 1 as a warning; the note does not count
		expect(countForTab(0, 0, report)).toBe(5)
		// and what the viewer found itself: 1 amount that does not follow, 3 remarks
		expect(countForTab(1, 3, report)).toBe(9)
		// a document without schema and rules
		expect(countForTab(1, 3, null)).toBe(4)
		expect(countForTab(0, 0, null)).toBe(0)
	})

	it('counts rules, not places', () => {
		expect(summarize(findings)).toEqual({ fatal: 2, warning: 1, information: 1 })
		expect(summarize([])).toEqual({ fatal: 0, warning: 0, information: 0 })
	})
})
