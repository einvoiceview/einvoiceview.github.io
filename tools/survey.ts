// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Runs every PDF and XML file below the given folders through the viewer's own reading and
// recognition code and prints what it made of them. For checking the code against collections of
// sample documents:
//
//     npm run survey -- <folder> [<folder> ...] [--check]
//
// With --check, every invoice that the viewer has a schema and rules for is also checked against
// them. That takes a second or more per invoice.
//
// The files are only read. Nothing is written and nothing leaves the machine.

import { readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import process from 'node:process'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { recalculate, scopeOf } from '../src/core/invoice/recalculate.ts'
import { LoadError, loadFile, type LoadedEntry } from '../src/core/load.ts'
import { validateDocument } from '../src/core/validation/index.ts'
import { installDomParser } from './node-dom.ts'
import { sourcesFromDisk } from './node-rules.ts'

installDomParser()

const checking = process.argv.includes('--check')
const folders = process.argv.slice(2).filter((argument) => !argument.startsWith('--'))
if (folders.length === 0) {
	console.error('usage: npm run survey -- <folder> [<folder> ...]')
	process.exit(2)
}

function* filesBelow(folder: string): Generator<string> {
	for (const entry of readdirSync(folder, { withFileTypes: true })) {
		if (entry.name === '.git' || entry.name === 'node_modules') continue
		const path = join(folder, entry.name)
		if (entry.isDirectory()) {
			yield* filesBelow(path)
		} else if (['.pdf', '.xml'].includes(extname(entry.name).toLowerCase())) {
			yield path
		}
	}
}

const counts = new Map<string, number>()
const notes = new Map<string, string[]>()

function count(key: string): void {
	counts.set(key, (counts.get(key) ?? 0) + 1)
}

function note(key: string, detail: string): void {
	const list = notes.get(key) ?? []
	list.push(detail)
	notes.set(key, list)
}

function describe(entry: LoadedEntry): string {
	if (!entry.xml) return 'not XML'
	if (!entry.detection) return 'malformed XML'
	const { syntax, kind, profile, specification, rootName, rootNamespace } = entry.detection
	if (kind === 'unknown') return `unknown XML: {${rootNamespace}}${rootName}`
	return `${syntax} ${kind}: ${profile ?? `unnamed specification ${specification ?? '(none)'}`}`
}

// How much of an invoice the readers found: the fields no invoice can do without.
function invoiceGaps(shown: string, entry: LoadedEntry): void {
	const invoice = entry.invoice
	if (!invoice || !entry.detection) return
	const missing = [
		invoice.number === null && 'number',
		invoice.issueDate === null && 'date',
		!invoice.seller?.name && 'seller',
		!invoice.buyer?.name && 'buyer',
		invoice.lines.length === 0 && 'lines',
		invoice.totals.due === null && 'amount due',
	].filter(Boolean)
	const found = missing.length === 0 ? 'with number, date, parties, lines and amount due' : `without ${missing.join(', ')}`
	count(`invoice in ${entry.detection.syntax} read ${found}`)
	if (missing.length > 0) note('invoice read with gaps', `${shown}: no ${missing.join(', ')}`)
}

// What recalculating the amounts of an invoice gives: the viewer's own check, apart from the rules.
function recalculation(shown: string, entry: LoadedEntry): void {
	if (!entry.invoice || !entry.detection) return
	const { checked, differences, scope } = recalculate(entry.invoice, scopeOf(entry.detection))
	if (checked === 0) return count('recalculated: nothing to calculate with')
	count(`recalculated (${scope}): ${differences.length === 0 ? 'every amount follows from the others' : 'amounts that do not follow'}`)
	if (differences.length > 0) {
		const described = differences
			.slice(0, 4)
			.map((entry) => `${entry.kind}${entry.line ? ` ${entry.line}` : ''}${entry.rate ? ` ${entry.rate}%` : ''} ${entry.stated} vs ${entry.calculated}${entry.lineByLine ? ' (line by line)' : ''}`)
		note('amounts that do not follow', `${shown}: ${described.join('; ')}${differences.length > 4 ? `; and ${differences.length - 4} more` : ''}`)
	}
}

function otherGaps(shown: string, entry: LoadedEntry): void {
	const despatch = entry.despatch
	if (despatch) {
		const missing = [
			despatch.number === null && 'number',
			!despatch.supplier?.name && 'despatching party',
			!despatch.recipient?.name && 'recipient',
			despatch.lines.length === 0 && 'lines',
			despatch.lines.some((line) => line.deliveredQuantity === null) && 'a delivered quantity',
		].filter(Boolean)
		count(`despatch advice read ${missing.length === 0 ? 'with number, parties and lines' : `without ${missing.join(', ')}`}`)
		if (missing.length > 0) note('despatch advice read with gaps', `${shown}: no ${missing.join(', ')}`)
	}
	const catalogue = entry.catalogue
	if (catalogue) {
		const missing = [
			catalogue.number === null && 'number',
			!catalogue.provider?.name && 'provider',
			!catalogue.receiver?.name && 'receiver',
			catalogue.lines.length === 0 && 'lines',
			catalogue.lines.some((line) => line.name === null) && 'an item name',
		].filter(Boolean)
		count(`catalogue read ${missing.length === 0 ? 'with number, parties and lines' : `without ${missing.join(', ')}`}`)
		if (missing.length > 0) note('catalogue read with gaps', `${shown}: no ${missing.join(', ')}`)
	}
}

// What the schema and the rules say about an invoice.
async function checkInvoice(shown: string, entry: LoadedEntry): Promise<void> {
	if (!checking || !entry.xml?.document || !entry.detection) return
	// One line per file before and after, on the error stream: a check that takes long shows
	// which file it is stuck on.
	process.stderr.write(`checking ${shown} (${entry.bytes.length} bytes) ... `)
	const started = performance.now()
	const report = await validateDocument(entry.xml.document, entry.detection, entry.bytes, sourcesFromDisk)
	process.stderr.write(`${((performance.now() - started) / 1000).toFixed(1)} s\n`)
	if (report.schemas.length === 0) return
	const broken = report.schemas.find((schema) => schema.findings.length > 0)
	const schemaErrors = broken?.findings.length ?? 0
	const ruleErrors = new Set(report.findings.filter((finding) => finding.severity === 'fatal').map((finding) => finding.id))
	const verdict =
		schemaErrors > 0 ? 'breaks the schema' : ruleErrors.size > 0 ? 'valid against the schema, breaks rules' : 'valid against the schema, no rule broken'
	count(`checked (${report.schemas.map((schema) => schema.title).join(' + ')}; ${report.ruleSets.map((set) => set.title).join(' + ')}): ${verdict}`)
	if (broken) note('breaks the schema', `${shown}: ${broken.title}, line ${broken.findings[0]!.line}: ${broken.findings[0]!.message.slice(0, 170)}`)
	else if (ruleErrors.size > 0) note('breaks rules', `${shown}: ${[...ruleErrors].slice(0, 8).join(', ')}`)
	if (report.unevaluated.length > 0) note('rules that could not be evaluated', `${shown}: ${[...new Set(report.unevaluated.map((entry) => entry.id))].slice(0, 6).join(', ')}`)
}

function orderGaps(shown: string, entry: LoadedEntry): void {
	const order = entry.order
	if (!order || !entry.detection) return
	// a response may name its parties by identifier only, and may answer the order as a whole
	const named = (party: typeof order.seller): boolean =>
		!!party && (party.name !== null || party.identifiers.length > 0 || party.electronicAddress !== null)
	const needsLines = order.kind === 'order' || order.kind === 'orderChange' || order.kind === 'orderAgreement'
	const missing = [
		order.number === null && 'number',
		order.issueDate === null && 'date',
		!named(order.seller) && 'seller',
		!named(order.buyer) && 'buyer',
		needsLines && order.lines.length === 0 && 'lines',
	].filter(Boolean)
	const found = missing.length === 0 ? 'with number, date, parties and lines' : `without ${missing.join(', ')}`
	count(`${order.kind} in ${entry.detection.syntax} read ${found}`)
	if (missing.length > 0) note('order read with gaps', `${shown}: no ${missing.join(', ')}`)
}

const getPdfJs = () => Promise.resolve(pdfjs)

for (const folder of folders) {
	for (const path of filesBelow(folder)) {
		const shown = relative(folder, path)
		try {
			const file = await loadFile(shown, new Uint8Array(readFileSync(path)), getPdfJs)
			if (file.kind === 'pdf') {
				count(`PDF with ${file.entries.length === 0 ? 'no' : file.entries.length === 1 ? 'one' : 'several'} embedded file(s)`)
				if (file.entries.length === 0) continue
				const main = file.entries[file.preferred]!
				const known = main.detection !== null && main.detection.kind !== 'unknown'
				count(`  in PDF: ${describe(main)}`)
				invoiceGaps(shown, main)
				recalculation(shown, main)
				orderGaps(shown, main)
				otherGaps(shown, main)
				await checkInvoice(shown, main)
				if (!known) note('PDF whose embedded files hold no known document', `${shown}: ${file.entries.map((entry) => entry.name).join(', ')}`)
			} else {
				const entry = file.entries[0]!
				count(`XML file: ${describe(entry)}`)
				invoiceGaps(shown, entry)
				recalculation(shown, entry)
				orderGaps(shown, entry)
				otherGaps(shown, entry)
				await checkInvoice(shown, entry)
				if (!entry.detection) note('malformed XML file', `${shown}: ${entry.xml?.error ?? ''}`)
			}
		} catch (error) {
			const reason = error instanceof LoadError ? error.reason : String(error)
			count(`failed: ${reason}`)
			note(`failed: ${reason}`, shown)
		}
	}
}

console.log('\nWhat the files were recognized as:\n')
for (const [key, value] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
	console.log(`${String(value).padStart(6)}  ${key}`)
}
for (const [key, list] of notes) {
	console.log(`\n${key} (${list.length}):`)
	for (const detail of list.slice(0, Number(process.env.EIV_SURVEY_LIST ?? 25))) {
		console.log(`  ${detail}`)
	}
	if (list.length > Number(process.env.EIV_SURVEY_LIST ?? 25)) console.log(`  and ${list.length - Number(process.env.EIV_SURVEY_LIST ?? 25)} more`)
}
