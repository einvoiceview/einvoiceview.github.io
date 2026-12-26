// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Checks the two invoice readers against each other. The XRechnung test suite holds the same
// business cases twice, once in UBL and once in CII (files ending in _ubl.xml and _uncefact.xml).
// Read through the two readers, each pair has to give the same invoice. Where it does not, one of
// the readers has a field wrong, or the two files of the test suite really differ.
//
//     npm run compare -- <folder> [--all]
//
// Prints the fields that differ, most frequent first. With --all, every difference of every pair.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import process from 'node:process'
import { detect } from '../src/core/detect.ts'
import { parseInvoice } from '../src/core/invoice/index.ts'
import { parseXml } from '../src/core/xml.ts'
import { installDomParser } from './node-dom.ts'

installDomParser()

const all = process.argv.includes('--all')
const folders = process.argv.slice(2).filter((argument) => !argument.startsWith('--'))
if (folders.length === 0) {
	console.error('usage: npm run compare -- <folder> [--all]')
	process.exit(2)
}

function* filesBelow(folder: string): Generator<string> {
	for (const entry of readdirSync(folder, { withFileTypes: true })) {
		if (entry.name === '.git' || entry.name === 'node_modules') continue
		const path = join(folder, entry.name)
		if (entry.isDirectory()) yield* filesBelow(path)
		else yield path
	}
}

function read(path: string): unknown {
	const parsed = parseXml(new Uint8Array(readFileSync(path)))
	if (!parsed.document) return null
	return parseInvoice(parsed.document, detect(parsed.document))
}

// Numbers are compared by value ("19" and "19.00" are the same rate), text by its words.
function normalize(value: unknown): unknown {
	if (typeof value !== 'string') return value
	const trimmed = value.replace(/\s+/g, ' ').trim()
	return /^-?\d+(\.\d+)?$/.test(trimmed) ? String(Number(trimmed)) : trimmed
}

function differences(a: unknown, b: unknown, path: string, found: string[]): void {
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) found.push(`${path}: ${a.length} entries in UBL, ${b.length} in CII`)
		for (let index = 0; index < Math.min(a.length, b.length); index++) {
			differences(a[index], b[index], `${path}[]`, found)
		}
	} else if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
		const left = a as Record<string, unknown>
		const right = b as Record<string, unknown>
		for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
			differences(left[key], right[key], path ? `${path}.${key}` : key, found)
		}
	} else if (normalize(a) !== normalize(b)) {
		const show = (value: unknown): string => JSON.stringify(value)?.slice(0, 70) ?? 'undefined'
		found.push(`${path}: UBL ${show(a)}, CII ${show(b)}`)
	}
}

let pairs = 0
let equal = 0
const byField = new Map<string, { count: number; example: string }>()

for (const folder of folders) {
	for (const ubl of filesBelow(folder)) {
		if (!ubl.endsWith('_ubl.xml')) continue
		const cii = ubl.replace(/_ubl\.xml$/, '_uncefact.xml')
		if (!existsSync(cii)) continue
		pairs++
		const found: string[] = []
		differences(read(ubl), read(cii), '', found)
		if (found.length === 0) equal++
		for (const difference of found) {
			const field = difference.slice(0, difference.indexOf(':'))
			const entry = byField.get(field) ?? { count: 0, example: `${basename(ubl)}: ${difference}` }
			entry.count++
			byField.set(field, entry)
			if (all) console.log(`${basename(ubl)}: ${difference}`)
		}
	}
}

console.log(`\n${pairs} pairs, ${equal} of them read as the same invoice from both syntaxes.\n`)
for (const [field, entry] of [...byField].sort((a, b) => b[1].count - a[1].count)) {
	console.log(`${String(entry.count).padStart(4)}  ${field}\n        ${entry.example}`)
}
