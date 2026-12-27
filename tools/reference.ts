// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Checks the viewer's rule evaluator against a reference: SaxonJS running the stylesheets that
// the rule publishers compile from the same rules. The viewer does not ship SaxonJS, which is
// not open source; it is a development tool here and nothing more.
//
// Run it whenever the rule files in /rules, the evaluator or its XPath engine change:
//
//     npm run reference -- --en16931 <folder> --xrechnung <folder> --samples <folder>
//
//   --en16931    a clone of https://github.com/ConnectingEurope/eInvoicing-EN16931 at the version in /rules
//   --xrechnung  the unpacked release of https://github.com/itplr-kosit/xrechnung-schematron in /rules
//   --samples    a clone of https://github.com/itplr-kosit/xrechnung-testsuite
//   --damaged N  how many damaged copies of each sample to try (default 6)
//
// It runs three things through both and compares the rules each reports as failed:
// the unit tests of EN 16931, whole sample invoices, and damaged copies of them.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { validate } from '../src/core/validation/evaluate.ts'
import type { RuleSetId } from '../src/core/validation/index.ts'
import { compileRules, type CompiledRules } from '../src/core/validation/schematron.ts'
import { installDomParser } from './node-dom.ts'
import { loadRulesFromDisk } from './node-rules.ts'

installDomParser()
const require = createRequire(import.meta.url)
const SaxonJS = require('saxon-js')

function argument(name: string, fallback?: string): string {
	const index = process.argv.indexOf(`--${name}`)
	const value = index >= 0 ? process.argv[index + 1] : fallback
	if (value === undefined) {
		console.error(`missing --${name}. See the head of tools/reference.ts.`)
		process.exit(2)
	}
	return value
}

const en16931 = argument('en16931')
const xrechnung = argument('xrechnung')
const samples = argument('samples')
const damagedCopies = Number(argument('damaged', '6'))

const STYLESHEETS: Record<RuleSetId, string> = {
	'en16931-ubl': join(en16931, 'ubl/xslt/EN16931-UBL-validation.xslt'),
	'en16931-cii': join(en16931, 'cii/xslt/EN16931-CII-validation.xslt'),
	'xrechnung-ubl': join(xrechnung, 'schematron/ubl/XRechnung-UBL-validation.xsl'),
	'xrechnung-cii': join(xrechnung, 'schematron/cii/XRechnung-CII-validation.xsl'),
}

// SaxonJS runs a stylesheet in a compiled form. Compiling takes about half a minute for the
// large ones, so the result is kept between runs.
function compiledStylesheet(id: RuleSetId): unknown {
	const cache = join(tmpdir(), 'einvoiceview-reference')
	mkdirSync(cache, { recursive: true })
	const source = STYLESHEETS[id]
	const target = join(cache, `${id}-${statSync(source).size}-${Math.round(statSync(source).mtimeMs)}.sef.json`)
	if (!existsSync(target)) {
		console.log(`compiling ${source} for the reference`)
		const compiler = require.resolve('xslt3/xslt3.js')
		const run = spawnSync(process.execPath, [compiler, `-xsl:${source}`, `-export:${target}`, '-nogo'], { stdio: 'inherit' })
		if (run.status !== 0) throw new Error(`xslt3 could not compile ${source}`)
	}
	return JSON.parse(readFileSync(target, 'utf8'))
}

interface Outcome {
	failed: string[]
	/** The reference stops at the first rule that raises an error. The evaluator skips that rule. */
	aborted: boolean
	skipped: number
}

function reference(stylesheet: unknown, text: string): Outcome {
	try {
		const output: string = SaxonJS.transform({ stylesheetInternal: stylesheet, sourceText: text, destination: 'serialized' }, 'sync').principalResult
		const ids = [...output.matchAll(/<svrl:(?:failed-assert|successful-report)\b[^>]*\bid="([^"]*)"/g)].map((match) => match[1]!)
		return { failed: [...new Set(ids)].sort(), aborted: false, skipped: 0 }
	} catch {
		return { failed: [], aborted: true, skipped: 0 }
	}
}

async function evaluator(rules: CompiledRules, text: string): Promise<Outcome> {
	const result = await validate(rules, new DOMParser().parseFromString(text, 'application/xml'))
	return {
		failed: [...new Set(result.findings.map((finding) => finding.id))].sort(),
		aborted: false,
		skipped: result.unevaluated.length,
	}
}

function* filesBelow(folder: string, pattern: RegExp): Generator<string> {
	for (const entry of readdirSync(folder, { withFileTypes: true })) {
		if (entry.name === '.git') continue
		const path = join(folder, entry.name)
		if (entry.isDirectory()) yield* filesBelow(path, pattern)
		else if (pattern.test(entry.name)) yield path
	}
}

// Rules the reference gets wrong. SaxonJS computes integers as floating point numbers. The IBAN
// checksum is the remainder of a number with 24 digits, of which a floating point number keeps
// 16: xs:integer('123456781234567890131412') mod 97 gives 1 in SaxonJS and is 23. On the sample
// invoices of the ZUGFeRD corpus it therefore accepts a wrong IBAN and refuses correct ones. The
// evaluator computes these exactly (repairs.ts), and its unit tests hold it to that. The two are
// not compared on these rules.
const REFERENCE_CANNOT = new Set(['BR-DE-19', 'BR-DE-20'])

class Tally {
	title: string
	total = 0
	same = 0
	aborted = 0
	skippedOnly = 0
	setAside = 0
	different: string[] = []

	constructor(title: string) {
		this.title = title
	}

	add(label: string, expected: Outcome, actual: Outcome): void {
		this.total++
		const comparable = (failed: string[]): string => JSON.stringify(failed.filter((id) => !REFERENCE_CANNOT.has(id)))
		if (!expected.aborted && comparable(expected.failed) === comparable(actual.failed) && JSON.stringify(expected.failed) !== JSON.stringify(actual.failed)) {
			this.setAside++
		}
		if (expected.aborted) {
			this.aborted++
		} else if (comparable(expected.failed) === comparable(actual.failed) && actual.skipped === 0) {
			this.same++
		} else if (comparable(expected.failed) === comparable(actual.failed)) {
			// same failed rules, but the evaluator met an error in a rule where the reference did not
			this.skippedOnly++
		} else {
			const onlyReference = expected.failed.filter((id) => !actual.failed.includes(id))
			const onlyEvaluator = actual.failed.filter((id) => !expected.failed.includes(id))
			this.different.push(`${label}: only the reference ${JSON.stringify(onlyReference)}, only the evaluator ${JSON.stringify(onlyEvaluator)}`)
		}
	}

	print(): boolean {
		const compared = this.total - this.aborted
		console.log(
			`${this.title}: ${this.total} documents, same failed rules in ${this.same} of ${compared}` +
				(this.aborted > 0 ? `, reference aborted on ${this.aborted}` : '') +
				(this.skippedOnly > 0 ? `, evaluator skipped a rule the reference could evaluate in ${this.skippedOnly}` : '') +
				(this.setAside > 0 ? `, ${this.setAside} of them apart from ${[...REFERENCE_CANNOT].join(' and ')}, which the reference cannot compute` : ''),
		)
		for (const line of this.different.slice(0, 10)) console.log(`    DIFFERENT ${line}`)
		return this.different.length === 0
	}
}

// A small seeded generator, so that every run damages the documents in the same way.
function seeded(seed: number): () => number {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0
		let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296
	}
}

const VALUES = ['', 'X', '-1', '0', '99999.999', '2026-13-45', 'ZZ', '1.005', 'true']

// One element removed, emptied of sense, doubled, or with an attribute changed.
function damage(text: string, next: () => number): { text: string; what: string } | null {
	const document = new DOMParser().parseFromString(text, 'application/xml')
	const all = Array.from(document.getElementsByTagName('*')).slice(1)
	const pick = <T>(list: T[]): T => list[Math.floor(next() * list.length)]!
	const target = pick(all)
	const kind = Math.floor(next() * 4)
	let what: string
	if (kind === 0) {
		target.parentNode!.removeChild(target)
		what = `removed ${target.localName}`
	} else if (kind === 1) {
		const leaf = pick(all.filter((element) => element.children.length === 0))
		const value = pick(VALUES)
		leaf.textContent = value
		what = `set ${leaf.localName} to "${value}"`
	} else if (kind === 2) {
		target.parentNode!.insertBefore(target.cloneNode(true), target)
		what = `doubled ${target.localName}`
	} else {
		const withAttributes = all.filter((element) => element.attributes.length > 0)
		if (withAttributes.length === 0) return null
		const element = pick(withAttributes)
		const attribute = element.attributes[0]!
		element.setAttribute(attribute.name, pick(VALUES))
		what = `changed @${attribute.name} of ${element.localName}`
	}
	return { text: new XMLSerializer().serializeToString(document), what }
}

let agreed = true
const started = Date.now()

for (const [id, samplePattern] of [
	['en16931-ubl', /_ubl\.xml$/],
	['en16931-cii', /_uncefact\.xml$/],
	['xrechnung-ubl', /_ubl\.xml$/],
	['xrechnung-cii', /_uncefact\.xml$/],
] as const) {
	const stylesheet = compiledStylesheet(id)
	const source = await loadRulesFromDisk(id)
	const rules = compileRules(id, source.main, source.includes)
	console.log(`\n## ${id} (${rules.checkCount} checks)`)

	if (id === 'en16931-ubl') {
		// the unit tests of EN 16931: each names rules that must pass and rules that must fail
		const tally = new Tally('  unit tests')
		let unmet = 0
		for (const folder of ['test/Invoice-unit-UBL', 'test/CreditNote-unit-UBL']) {
			for (const path of filesBelow(join(en16931, folder), /\.xml$/)) {
				const set = new DOMParser().parseFromString(readFileSync(path, 'utf8'), 'application/xml')
				for (const test of Array.from(set.documentElement.children).filter((child) => child.localName === 'test')) {
					const parts = Array.from(test.children)
					const subject = parts.find((part) => part.localName !== 'assert')
					if (!subject) continue
					const expectations = parts.filter((part) => part.localName === 'assert').flatMap((assert) => Array.from(assert.children))
					const text = new XMLSerializer().serializeToString(subject)
					const actual = await evaluator(rules, text)
					tally.add(path, reference(stylesheet, text), actual)
					const pass = expectations.filter((entry) => entry.localName === 'success').map((entry) => entry.textContent!.trim())
					const fail = expectations.filter((entry) => ['error', 'warning', 'fatal'].includes(entry.localName)).map((entry) => entry.textContent!.trim())
					if (!pass.every((rule) => !actual.failed.includes(rule)) || !fail.every((rule) => actual.failed.includes(rule))) unmet++
				}
			}
		}
		agreed = tally.print() && agreed
		console.log(`  unit test expectations the evaluator did not meet: ${unmet}`)
		agreed = agreed && unmet === 0
	}

	const whole = new Tally('  whole documents')
	const damaged = new Tally('  damaged copies')
	let index = 0
	for (const path of filesBelow(samples, samplePattern)) {
		const text = readFileSync(path, 'utf8')
		whole.add(path, reference(stylesheet, text), await evaluator(rules, text))
		const next = seeded(++index * 7919)
		for (let copy = 0; copy < damagedCopies; copy++) {
			const broken = damage(text, next)
			if (!broken) continue
			damaged.add(`${path} (${broken.what})`, reference(stylesheet, broken.text), await evaluator(rules, broken.text))
		}
	}
	agreed = whole.print() && agreed
	agreed = damaged.print() && agreed
}

console.log(`\n${agreed ? 'The evaluator agrees with the reference.' : 'The evaluator and the reference DISAGREE.'} (${Math.round((Date.now() - started) / 1000)} s)`)
process.exit(agreed ? 0 : 1)
