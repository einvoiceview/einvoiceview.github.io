// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2027 Alexander Graef

// Finds out which rules have a page of their own in the documentation of their publisher, and
// writes that down for the viewer (src/core/validation/rule-links.data.ts).
//
// OpenPeppol is the one publisher with a page per rule: for the rules of Peppol BIS Billing, for
// the rules of the other Peppol documents, and for the rules of EN 16931 as they apply to UBL.
// The lists of those pages are read from docs.peppol.eu and held against the rule files in
// /rules. A rule is linked only where a page for it is listed. For a rule set on the Cross
// Industry Invoice the page of a rule of EN 16931 describes the rule for UBL; it is linked where
// CEN's own two rule files word the rule the same. XRechnung has rules of Peppol BIS Billing
// under Peppol's numbers; they are linked where their wording is Peppol's.
//
//     npm run rule-links            writes the file
//     npm run rule-links -- --check says whether the file is still what the lists give

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { RULE_SETS, type RuleSetId } from '../src/core/validation/rule-sets.ts'
import { installDomParser } from './node-dom.ts'
import { loadRulesFromDisk } from './node-rules.ts'

installDomParser()

const SITE = 'https://docs.peppol.eu/poacc/'
const BILLING = `${SITE}billing/3.0/rules/ubl-peppol/`
const EN16931_UBL = `${SITE}billing/3.0/rules/ubl-tc434/`
const OTHERS = `${SITE}upgrade-3/rules/`
const TARGET = fileURLToPath(new URL('../src/core/validation/rule-links.data.ts', import.meta.url))

async function page(address: string): Promise<string> {
	const response = await fetch(address, { headers: { 'User-Agent': 'Mozilla/5.0 (rule list reader)' } })
	if (!response.ok) throw new Error(`${address}: ${response.status}`)
	return response.text()
}

/** The last part of every link of a page that leads one level below `folder`. */
function linked(html: string, folder: string): Set<string> {
	const found = new Set<string>()
	for (const match of html.matchAll(/href="([^"#]+)"/g)) {
		const parts = match[1]!.split('/').filter((part) => part !== '' && part !== '..' && part !== '.')
		if (parts.length >= 2 && parts[parts.length - 2] === folder) found.add(parts[parts.length - 1]!)
	}
	return found
}

/** Every rule of a rule set with its wording; what the rule puts in from the document is left out. */
async function rules(id: RuleSetId): Promise<Map<string, string>> {
	const source = await loadRulesFromDisk(id)
	const found = new Map<string, string>()
	for (const text of [source.main, ...Object.values(source.includes)]) {
		const schema = new DOMParser().parseFromString(text, 'application/xml')
		for (const check of Array.from(schema.getElementsByTagName('*'))) {
			const number = check.getAttribute('id')
			if ((check.localName !== 'assert' && check.localName !== 'report') || !number) continue
			const wording = Array.from(check.childNodes)
				.map((node) => (node.nodeType === 3 ? (node.textContent ?? '') : ' * '))
				.join('')
				.replace(/\s+/g, ' ')
				.trim()
			found.set(number, wording)
		}
	}
	return found
}

interface Entry {
	base: string
	forUbl: boolean
	only?: string[]
	except?: string[]
}

/** The shortest way to say which rules of a rule set have a page. Null where none has. */
function entry(base: string, all: string[], withPage: Set<string>, forUbl = false): Entry | null {
	const yes = all.filter((number) => withPage.has(number)).sort()
	const no = all.filter((number) => !withPage.has(number)).sort()
	if (yes.length === 0) return null
	if (no.length === 0) return { base, forUbl }
	return no.length <= yes.length ? { base, forUbl, except: no } : { base, forUbl, only: yes }
}

const billing = linked(await page(BILLING), 'ubl-peppol')
const en16931 = linked(await page(EN16931_UBL), 'ubl-tc434')
const lists = [...linked(await page(OTHERS), 'rules')]
const others = new Set<string>()
for (const list of lists) for (const number of linked(await page(`${OTHERS}${list}/`), 'rules')) if (!lists.includes(number)) others.add(number)
console.log(`pages listed: Peppol BIS Billing ${billing.size}, EN 16931 for UBL ${en16931.size}, other Peppol documents ${others.size} in ${lists.length} lists`)

/** The wording of a rule without its own number in front ("[BR-01]-An Invoice shall ..."). */
function bare(number: string, wording: string | undefined): string | undefined {
	if (wording === undefined) return undefined
	const front = `[${number}]`
	return (wording.startsWith(front) ? wording.slice(front.length).replace(/^\s*-?\s*/, '') : wording).trim()
}

const ublWording = await rules('en16931-ubl')
const billingWording = await rules('peppol-billing')
const entries: [RuleSetId, Entry][] = []
for (const id of Object.keys(RULE_SETS) as RuleSetId[]) {
	const own = await rules(id)
	const all = [...own.keys()]
	let found: Entry | null = null
	if (id === 'peppol-billing') found = entry(BILLING, all, billing)
	else if (id.startsWith('peppol-')) found = entry(OTHERS, all, others)
	else if (id === 'en16931-ubl') found = entry(EN16931_UBL, all, en16931)
	else if (id === 'en16931-cii' || id.startsWith('facturx-')) {
		// the page describes the rule for UBL: only where CEN words the rule the same for both
		const same = new Set(all.filter((number) => en16931.has(number) && bare(number, ublWording.get(number)) === bare(number, own.get(number))))
		found = entry(EN16931_UBL, all, same, true)
	} else if (id === 'xrechnung-ubl' || id === 'xrechnung-cii') {
		// XRechnung takes rules over from Peppol BIS Billing under Peppol's numbers: linked where the wording is Peppol's
		const same = new Set(all.filter((number) => billing.has(number) && bare(number, billingWording.get(number)) === bare(number, own.get(number))))
		found = entry(BILLING, all, same, id === 'xrechnung-cii')
	}
	const count = found ? (found.only ? found.only.length : all.length - (found.except?.length ?? 0)) : 0
	console.log(`${id.padEnd(18)} ${String(all.length).padStart(4)} rules, ${String(count).padStart(4)} with a page${found?.forUbl ? ' (described for UBL)' : ''}`)
	if (found) entries.push([id, found])
}

const list = (name: string, numbers: string[] | undefined): string => (numbers ? `\n\t\t${name}: '${numbers.join(' ')}',` : '')
const body = entries
	.map(([id, found]) => `\t'${id}': {\n\t\tbase: '${found.base}',${found.forUbl ? '\n\t\tforUbl: true,' : ''}${list('only', found.only)}${list('except', found.except)}\n\t},`)
	.join('\n')
const text = `// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2027 Alexander Graef

// Which rules have a page of their own in OpenPeppol's documentation. Written by
// tools/rule-links.ts from the lists of rules at docs.peppol.eu, held against the rule files in
// /rules. Not to be changed by hand: run "npm run rule-links".

import type { RulePages } from './rule-links.ts'
import type { RuleSetId } from './rule-sets.ts'

export const RULE_PAGES: Partial<Record<RuleSetId, RulePages>> = {
${body}
}
`

if (process.argv.includes('--check')) {
	const current = readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n')
	if (current === text) console.log('rule-links.data.ts is what the lists give')
	else {
		console.log('rule-links.data.ts differs from what the lists give: run "npm run rule-links" and look at the change')
		process.exitCode = 1
	}
} else {
	writeFileSync(TARGET, text)
	console.log(`written: ${TARGET}`)
}
