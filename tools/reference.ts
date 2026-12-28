// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Checks the viewer's rule evaluator against a reference: SaxonJS running the stylesheets that
// the rule publishers compile from the same rules. The viewer does not ship SaxonJS, which is
// not open source; it is a development tool here and nothing more.
//
// Run it whenever the rule files in /rules, the evaluator or its XPath engine change:
//
//     npm run reference -- --en16931 <folder> --xrechnung <folder> --samples <folder> --facturx <folder>
//                          --peppol <folder> --peppol-tests <folder> --orderx <folder> --zugferd1 <file>
//
// Each of these names where the reference for some rule sets is. A rule set whose reference is
// not named is left out, and the run says so.
//
//   --en16931       a clone of https://github.com/ConnectingEurope/eInvoicing-EN16931 at the version in /rules
//   --xrechnung     the unpacked release of https://github.com/itplr-kosit/xrechnung-schematron in /rules
//   --samples       a clone of https://github.com/itplr-kosit/xrechnung-testsuite
//   --facturx       the unpacked package of ZUGFeRD and Factur-X at the version in /rules (the folder
//                   that holds "Schema" and "Examples")
//   --peppol        the stylesheets compiled from the Peppol rules of the release in /rules
//                   (PEPPOLBIS-T01.xslt and so on, PEPPOL-EN16931-UBL.xslt). OpenPeppol publishes the
//                   rules, not stylesheets; https://github.com/phax/phive-rules has them compiled, in
//                   phive-rules-peppol/src/main/resources/external/schematron/openpeppol/<release>/xslt
//   --peppol-tests  a clone of https://github.com/OpenPEPPOL/poacc-upgrade-3 or of
//                   https://github.com/OpenPEPPOL/peppol-bis-invoice-3 at the release in /rules, for
//                   the unit tests and examples in its folder "rules". May be given more than once.
//   --orderx        the unpacked package of Order-X (the folder that holds "04-XSD-UML-SCHEMATRON")
//   --zugferd1      the stylesheet compiled from the rules of ZUGFeRD 1.0, such as
//                   validator/src/main/resources/xslt/ZUGFeRD_1p0.xslt of
//                   https://github.com/ZUGFeRD/mustangproject
//   --more          a folder of further sample documents of any kind, such as the invoices embedded
//                   in the PDF files of https://github.com/ZUGFeRD/corpus, taken out. May be given
//                   more than once.
//   --damaged N     how many damaged copies of each sample to try (default 6)
//   --only TEXT     only the rule sets whose name contains this, such as "facturx"
//
// It runs three things through both and compares the rules each reports as failed: unit tests
// where the publisher has them (EN 16931, Peppol), whole sample documents, and damaged copies of
// them. A rule set gets every sample of its syntax, of whatever profile: a document of another
// profile breaks many rules, which is what a comparison wants.
//
// Read the figures, not the last line alone: where the reference aborts, nothing is compared.

import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import process from 'node:process'
import { detect } from '../src/core/detect.ts'
import { validate } from '../src/core/validation/evaluate.ts'
import type { RuleSetId } from '../src/core/validation/index.ts'
import { compileRules, type CompiledRules } from '../src/core/validation/schematron.ts'
import { installDomParser } from './node-dom.ts'
import { loadRulesFromDisk } from './node-rules.ts'

installDomParser()
const require = createRequire(import.meta.url)
const SaxonJS = require('saxon-js')

/** Every value given for an option, in the order given. */
function values(name: string): string[] {
	const found: string[] = []
	process.argv.forEach((word, index) => {
		if (word === `--${name}` && process.argv[index + 1] !== undefined) found.push(process.argv[index + 1]!)
	})
	return found
}

const folder = (name: string): string | null => values(name)[0] ?? null

const en16931 = folder('en16931')
const xrechnung = folder('xrechnung')
const samples = folder('samples')
const facturX = folder('facturx')
const peppol = folder('peppol')
const peppolTests = values('peppol-tests')
const orderX = folder('orderx')
const zugferd1 = folder('zugferd1')
const more = values('more')
const damagedCopies = Number(folder('damaged') ?? '6')
const only = folder('only') ?? ''

const within = (base: string | null, path: string): string | null => (base === null ? null : join(base, path))

// the stylesheet of a ZUGFeRD and Factur-X profile, in the package's folder of that profile
const profileStylesheet = (group: string, name: string): string | null => within(facturX, `Schema/${group}/_XSLT_${name}/FACTUR-X_${name}.xslt`)
// that of an Order-X profile
const orderStylesheet = (group: string, name: string): string | null =>
	within(orderX, `04-XSD-UML-SCHEMATRON/${group}/Schematron/SCRDMCCBDACIOMessageStructure_100pD20B_${name}-compiled.xsl`)

/** Where the reference stylesheet of each rule set is, or null where its folder was not named. */
const STYLESHEETS: Record<RuleSetId, string | null> = {
	'en16931-ubl': within(en16931, 'ubl/xslt/EN16931-UBL-validation.xslt'),
	'en16931-cii': within(en16931, 'cii/xslt/EN16931-CII-validation.xslt'),
	'xrechnung-ubl': within(xrechnung, 'schematron/ubl/XRechnung-UBL-validation.xsl'),
	'xrechnung-cii': within(xrechnung, 'schematron/cii/XRechnung-CII-validation.xsl'),
	'facturx-minimum': profileStylesheet('0_Factur-X_1.10.0_MINIMUM', 'MINIMUM'),
	'facturx-basicwl': profileStylesheet('1_Factur-X_1.10.0_BASICWL', 'BASIC-WL'),
	'facturx-basic': profileStylesheet('2_Factur-X_1.10.0_BASIC', 'BASIC'),
	'facturx-en16931': profileStylesheet('3_Factur-X_1.10.0_EN16931', 'EN16931'),
	'facturx-extended': profileStylesheet('4_Factur-X_1.10.0_EXTENDED', 'EXTENDED'),
	'peppol-billing': within(peppol, 'PEPPOL-EN16931-UBL.xslt'),
	'peppol-t01': within(peppol, 'PEPPOLBIS-T01.xslt'),
	'peppol-t16': within(peppol, 'PEPPOLBIS-T16.xslt'),
	'peppol-t19': within(peppol, 'PEPPOLBIS-T19.xslt'),
	'peppol-t58': within(peppol, 'PEPPOLBIS-T58.xslt'),
	'peppol-t71': within(peppol, 'PEPPOLBIS-T71.xslt'),
	'peppol-t76': within(peppol, 'PEPPOLBIS-T76.xslt'),
	'peppol-t77': within(peppol, 'PEPPOLBIS-T77.xslt'),
	'peppol-t110': within(peppol, 'PEPPOLBIS-T110.xslt'),
	'peppol-t111': within(peppol, 'PEPPOLBIS-T111.xslt'),
	'peppol-t114': within(peppol, 'PEPPOLBIS-T114.xslt'),
	'peppol-t115': within(peppol, 'PEPPOLBIS-T115.xslt'),
	'peppol-t116': within(peppol, 'PEPPOLBIS-T116.xslt'),
	'orderx-basic': orderStylesheet('Basic', 'BASIC'),
	'orderx-comfort': orderStylesheet('Comfort', 'COMFORT'),
	'orderx-extended': orderStylesheet('Extended', 'EXTENDED'),
	'zugferd-1': zugferd1,
}

// What SaxonJS compiles wrong, by rule set: the text in the stylesheet, and text that says the
// same and compiles right. Without it the reference aborts on nearly every document and there
// is nothing to compare.
//
// Two rules of the profile EXTENDED (BR-FXEXT-CO-10 and BR-FXEXT-CO-13) round a sum with
// "sum(...) * xs:decimal(100)) div xs:decimal(100)". The sum of values without a type is a
// floating point number, and so is its product with a decimal. SaxonJS compiles the
// multiplication for two decimals and then refuses the number that sum() gives it ("Required
// item type of first operand of 'arith' is xs:decimal; supplied value is xs:double"). With the
// integer 100 the product is the same floating point number, and SaxonJS compiles it right.
//
// Three rule sets of Peppol (order, order change, order agreement) have a rule for "cbc:Amount |
// ... | cac:AnticipatedMonetaryTotal/cbc:*". Where a template has a priority, as every rule of a
// compiled stylesheet has, SaxonJS never matches the alternative of such a union that ends in
// "prefix:*": the amounts under the totals are then not checked for their currency, which the unit
// tests of OpenPeppol expect and the evaluator does. Written as "node()[self::cbc:*]" the
// alternative selects the same elements, and SaxonJS matches it.
const REFERENCE_NEEDS: Partial<Record<RuleSetId, [string, string][]>> = {
	'facturx-extended': [['* xs:decimal(100)) div xs:decimal(100)', '* 100) div 100']],
	'peppol-t01': [[' | cac:AnticipatedMonetaryTotal/cbc:*"', ' | cac:AnticipatedMonetaryTotal/node()[self::cbc:*]"']],
	'peppol-t114': [[' | cac:AnticipatedMonetaryTotal/cbc:*"', ' | cac:AnticipatedMonetaryTotal/node()[self::cbc:*]"']],
	'peppol-t110': [[' | cac:LegalMonetaryTotal/cbc:*"', ' | cac:LegalMonetaryTotal/node()[self::cbc:*]"']],
}

// SaxonJS runs a stylesheet in a compiled form. Compiling takes about half a minute for the
// large ones, so the result is kept between runs.
function compiledStylesheet(id: RuleSetId, original: string): unknown {
	const cache = join(tmpdir(), 'einvoiceview-reference')
	mkdirSync(cache, { recursive: true })
	const changes = REFERENCE_NEEDS[id] ?? []
	const name = `${id}-${statSync(original).size}-${Math.round(statSync(original).mtimeMs)}${changes.length > 0 ? `-with-${changes.length}-changes` : ''}`
	const target = join(cache, `${name}.sef.json`)
	let source = original
	if (changes.length > 0) {
		// A copy with the changes, in a folder of its own together with the files the stylesheet
		// reads beside itself (its code lists): compiled, it looks for them where its source was.
		let text = readFileSync(original, 'utf8')
		for (const [from, to] of changes) {
			if (!text.includes(from)) throw new Error(`${original} no longer holds "${from}": see REFERENCE_NEEDS`)
			text = text.split(from).join(to)
		}
		const folder = join(cache, name)
		mkdirSync(folder, { recursive: true })
		for (const entry of readdirSync(dirname(original), { withFileTypes: true })) {
			if (entry.isFile()) copyFileSync(join(dirname(original), entry.name), join(folder, entry.name))
		}
		source = join(folder, basename(original))
		writeFileSync(source, text)
	}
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
	/** The rules the evaluator skipped, with the reason of the first. */
	skippedRules?: string
}

// What is compared: the rules that failed, by their identifiers. The rules of ZUGFeRD 1.0 have
// none. There the wording of a failed rule stands in, with how often it failed: the same wording
// serves many rules ("Element 'ram:ID' must occur exactly 1 times.").
function failures(found: { id: string; message: string }[]): string[] {
	const named = new Set<string>()
	const unnamed = new Map<string, number>()
	for (const { id, message } of found) {
		if (id) named.add(id)
		else unnamed.set(message, (unnamed.get(message) ?? 0) + 1)
	}
	return [...named, ...[...unnamed].map(([message, count]) => `${count} x ${message}`)].sort()
}

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' }

// A compiled stylesheet reports a failed rule in one of two ways: as an element of a report in
// SVRL, which is what most give, or as a message while it runs, which is what the stylesheets
// in the Order-X package do. Such a message is the wording of the rule and nothing else.
function reference(stylesheet: unknown, text: string): Outcome {
	try {
		const messages: { id: string; message: string }[] = []
		const output: string = SaxonJS.transform(
			{
				stylesheetInternal: stylesheet,
				sourceText: text,
				destination: 'serialized',
				deliverMessage: (content: { textContent?: string | null }) => {
					messages.push({ id: '', message: String(content.textContent ?? '').replace(/\s+/g, ' ').trim() })
				},
			},
			'sync',
		).principalResult
		const reported = [...output.matchAll(/<svrl:(failed-assert|successful-report)\b([^>]*)>([\s\S]*?)<\/svrl:\1>/g)].map((match) => ({
			id: /\bid="([^"]*)"/.exec(match[2]!)?.[1] ?? '',
			message: (/<svrl:text>([\s\S]*?)<\/svrl:text>/.exec(match[3]!)?.[1] ?? '')
				.replace(/&(?:lt|gt|quot|apos|amp);/g, (entity) => ENTITIES[entity]!)
				.replace(/\s+/g, ' ')
				.trim(),
		}))
		const found = [...reported, ...messages.filter((entry) => entry.message !== '')]
		return { failed: failures(found), aborted: false, skipped: 0 }
	} catch {
		return { failed: [], aborted: true, skipped: 0 }
	}
}

async function evaluator(rules: CompiledRules, text: string): Promise<Outcome> {
	const result = await validate(rules, new DOMParser().parseFromString(text, 'application/xml'))
	return {
		failed: failures(result.findings),
		aborted: false,
		skipped: result.unevaluated.length,
		skippedRules:
			result.unevaluated.length > 0
				? `${[...new Set(result.unevaluated.map((entry) => entry.id))].join(', ')} (${result.unevaluated[0]!.reason})`
				: undefined,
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
// not compared on these rules. Peppol BIS Billing has the same two rules under its own numbers;
// there the unit tests of OpenPeppol say what is right, and the evaluator meets them.
const REFERENCE_CANNOT = new Set(['BR-DE-19', 'BR-DE-20', 'DE-R-019', 'DE-R-020'])

class Tally {
	title: string
	total = 0
	same = 0
	aborted = 0
	skippedOnly = 0
	setAside = 0
	different: string[] = []
	skipped: string[] = []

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
			this.skipped.push(`${label}: ${actual.skippedRules ?? ''}`)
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
		for (const line of this.different.slice(0, Number(process.env.EIV_SHOW ?? 10))) console.log(`    DIFFERENT ${line}`)
		for (const line of this.skipped.slice(0, 5)) console.log(`    SKIPPED ${line}`)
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

// The sample documents, each read once and sorted by what it is.
interface Sample {
	path: string
	syntax: string
	root: string
}

function samplesBelow(base: string | null, pattern = /\.xml$/i): Sample[] {
	if (base === null) return []
	const found: Sample[] = []
	for (const path of filesBelow(base, pattern)) {
		const document = new DOMParser().parseFromString(readFileSync(path, 'utf8'), 'application/xml')
		if (document.getElementsByTagName('parsererror').length > 0 || !document.documentElement) continue
		const detection = detect(document)
		if (detection.syntax !== 'unknown') found.push({ path, syntax: detection.syntax, root: detection.rootName })
	}
	return found
}

const testSuiteUbl = samplesBelow(samples, /_ubl\.xml$/)
const testSuiteCii = samplesBelow(samples, /_uncefact\.xml$/)
// what else was named: the examples of the packages, of the Peppol repositories, and anything more
const others = [within(facturX, 'Examples'), orderX, ...peppolTests.map((clone) => join(clone, 'rules/examples')), ...more].flatMap((base) =>
	base !== null && existsSync(base) ? samplesBelow(base) : [],
)
const of = (syntax: string, ...roots: string[]): Sample[] =>
	others.filter((sample) => sample.syntax === syntax && (roots.length === 0 || roots.includes(sample.root)))

// The unit tests OpenPeppol keeps beside its rules say in their head which rule set they are for.
const peppolUnitTests = (configuration: RegExp): { folders: string[]; configuration: RegExp } => ({
	folders: peppolTests.flatMap((clone) => {
		const rules = join(clone, 'rules')
		return existsSync(rules) ? readdirSync(rules).filter((name) => name.startsWith('unit-')).map((name) => join(rules, name)) : []
	}),
	configuration,
})

interface Job {
	id: RuleSetId
	samples: Sample[]
	/** Unit tests: the folders they are in, and which of them are for this rule set. */
	unitTests?: { folders: string[]; configuration: RegExp }
}

const transaction = (id: RuleSetId, number: string, ...roots: string[]): Job => ({
	id,
	samples: of('ubl', ...roots),
	unitTests: peppolUnitTests(new RegExp(`^peppolbis-t${number}-`)),
})

const JOBS: Job[] = [
	{
		id: 'en16931-ubl',
		samples: testSuiteUbl,
		unitTests: { folders: en16931 === null ? [] : [join(en16931, 'test/Invoice-unit-UBL'), join(en16931, 'test/CreditNote-unit-UBL')], configuration: /./ },
	},
	{ id: 'en16931-cii', samples: testSuiteCii },
	{ id: 'xrechnung-ubl', samples: testSuiteUbl },
	{ id: 'xrechnung-cii', samples: testSuiteCii },
	...(['facturx-minimum', 'facturx-basicwl', 'facturx-basic', 'facturx-en16931', 'facturx-extended'] as const).map((id) => ({
		id,
		samples: [...testSuiteCii, ...of('cii')],
	})),
	{ id: 'peppol-billing', samples: [...testSuiteUbl, ...of('ubl', 'Invoice', 'CreditNote')], unitTests: peppolUnitTests(/^peppolbis-en16931-[a-z0-9]+-3[.]0-ubl/) },
	transaction('peppol-t01', '01', 'Order'),
	transaction('peppol-t16', '16', 'DespatchAdvice'),
	transaction('peppol-t19', '19', 'Catalogue'),
	transaction('peppol-t58', '58', 'ApplicationResponse'),
	transaction('peppol-t71', '71', 'ApplicationResponse'),
	transaction('peppol-t76', '76', 'OrderResponse'),
	transaction('peppol-t77', '77', 'Catalogue'),
	transaction('peppol-t110', '110', 'OrderResponse'),
	transaction('peppol-t111', '111', 'ApplicationResponse'),
	transaction('peppol-t114', '114', 'OrderChange'),
	transaction('peppol-t115', '115', 'OrderCancellation'),
	transaction('peppol-t116', '116', 'OrderResponse'),
	...(['orderx-basic', 'orderx-comfort', 'orderx-extended'] as const).map((id) => ({ id, samples: of('cio') })),
	{ id: 'zugferd-1', samples: of('zugferd1') },
]

const leftOut: string[] = []

for (const job of JOBS) {
	const { id } = job
	if (!id.includes(only)) continue
	const location = STYLESHEETS[id]
	if (location === null || !existsSync(location)) {
		leftOut.push(id)
		continue
	}
	const stylesheet = compiledStylesheet(id, location)
	const source = await loadRulesFromDisk(id)
	const rules = compileRules(id, source.main, source.includes, source.documents)
	console.log(`\n## ${id} (${rules.checkCount} checks)`)

	if (job.unitTests && job.unitTests.folders.length > 0) {
		// unit tests: each names rules that must pass and rules that must fail
		const own = new Set(rules.patterns.flatMap((pattern) => pattern.rules.flatMap((rule) => rule.checks.map((check) => check.id))))
		const tally = new Tally('  unit tests')
		let unmet = 0
		for (const folder of job.unitTests.folders) {
			for (const path of filesBelow(folder, /\.xml$/)) {
				const set = new DOMParser().parseFromString(readFileSync(path, 'utf8'), 'application/xml')
				if (!job.unitTests.configuration.test(set.documentElement.getAttribute('configuration') ?? '')) continue
				for (const test of Array.from(set.documentElement.children).filter((child) => child.localName === 'test')) {
					const parts = Array.from(test.children)
					const subject = parts.find((part) => part.localName !== 'assert')
					if (!subject) continue
					const expectations = parts.filter((part) => part.localName === 'assert').flatMap((assert) => Array.from(assert.children))
					const text = new XMLSerializer().serializeToString(subject)
					const actual = await evaluator(rules, text)
					tally.add(path, reference(stylesheet, text), actual)
					// only what this rule set can say: a test may also name rules of another one
					const named = (kinds: string[]): string[] =>
						expectations.filter((entry) => kinds.includes(entry.localName)).map((entry) => entry.textContent!.trim()).filter((rule) => own.has(rule))
					const pass = named(['success'])
					const fail = named(['error', 'warning', 'fatal'])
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
	for (const { path } of job.samples) {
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

if (leftOut.length > 0) console.log(`\nLeft out, because their reference was not named or not found: ${leftOut.join(', ')}`)
console.log(`\n${agreed ? 'The evaluator agrees with the reference.' : 'The evaluator and the reference DISAGREE.'} (${Math.round((Date.now() - started) / 1000)} s)`)
process.exit(agreed ? 0 : 1)
