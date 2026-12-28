// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The QR code a banking app reads to prepare a SEPA credit transfer, built from what an invoice
// says about its payment. After "Quick Response Code: Guidelines to Enable Data Capture for the
// Initiation of a SEPA Credit Transfer" of the European Payments Council (EPC069-12, version 3.0):
//
// - the content is a list of elements, one per line: the tag "BCD", the version, the character
//   set, "SCT", the BIC, the name of the beneficiary (up to 70 characters), the IBAN, the amount
//   as "EUR" and a number between 0.01 and 999999999.99, a purpose code, a structured reference
//   (up to 35) or a text (up to 140) for the remittance, and a note to the payer;
// - nothing follows the last element that is filled in;
// - at most 331 bytes, in a QR code of error correction level M and at most version 13.
//
// Version 002 is used, in which the BIC may be left out, with character set 1 (UTF-8).
//
// A code is only offered where the invoice gives everything it needs without guessing: an amount
// due in euro, and an IBAN whose check digits fit. It prepares a payment; the payer still sees
// and confirms it in the banking app.

import { compare, parseExact, toFixed, type Exact } from './decimal.ts'
import { compactIban, ibanChecksumFits } from './identifiers.ts'
import type { Invoice } from './invoice/model.ts'

export interface PaymentData {
	/** The beneficiary: who the account belongs to. */
	name: string
	iban: string
	bic: string | null
	/** The amount in euro with two decimal places: "226.10". */
	amount: string
	/** What the payer is to quote. */
	remittance: string
	/** Whether the remittance is a structured creditor reference (ISO 11649, "RF..."). */
	structured: boolean
}

const MAX_BYTES = 331
const MINIMUM: Exact = parseExact('0.01')!
const MAXIMUM: Exact = parseExact('999999999.99')!

// codes of UNTDID 4461 under which the seller collects the money himself: direct debit
const COLLECTED = new Set(['49', '59'])

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()
const bytes = (text: string): number => new TextEncoder().encode(text).length

/**
 * What a credit transfer for an invoice needs, or null where the invoice does not give it: no
 * amount due in euro within the limits, no IBAN that holds, nobody to name as beneficiary, or a
 * payment the seller collects by direct debit.
 */
export function paymentOf(invoice: Invoice): PaymentData | null {
	if (invoice.payment.meansCode !== null && COLLECTED.has(invoice.payment.meansCode.trim())) return null
	const due = invoice.totals.due
	if (!due || (due.currency ?? invoice.currency) !== 'EUR') return null
	const amount = parseExact(due.value)
	if (!amount || compare(amount, MINIMUM) < 0 || compare(amount, MAXIMUM) > 0) return null

	const transfer = invoice.payment.creditTransfers.find((entry) => entry.account !== null && ibanChecksumFits(entry.account))
	if (!transfer?.account) return null

	// the holder of the account as the invoice names him, else the payee, else the seller
	const name = oneLine(transfer.accountName ?? invoice.payee?.name ?? invoice.seller?.name ?? '').slice(0, 70)
	if (name === '') return null

	const reference = oneLine(invoice.payment.remittance ?? invoice.number ?? '')
	if (reference === '') return null
	const compact = reference.replace(/\s+/g, '').toUpperCase()
	const structured = /^RF[0-9]{2}[A-Z0-9]{1,21}$/.test(compact)
	const bic = transfer.bic?.replace(/\s+/g, '').toUpperCase() ?? ''

	return {
		name,
		iban: compactIban(transfer.account),
		bic: /^[A-Z0-9]{8}(?:[A-Z0-9]{3})?$/.test(bic) ? bic : null,
		amount: toFixed(amount, 2),
		remittance: structured ? compact : reference.slice(0, 140),
		structured,
	}
}

/** The content of the QR code for a payment. */
export function paymentCodeContent(payment: PaymentData): string {
	const build = (remittance: string): string =>
		[
			'BCD',
			'002',
			'1',
			'SCT',
			payment.bic ?? '',
			payment.name,
			payment.iban,
			`EUR${payment.amount}`,
			'',
			payment.structured ? remittance : '',
			payment.structured ? '' : remittance,
		]
			.join('\n')
			// nothing follows the last element that is filled in
			.replace(/\n+$/, '')

	let remittance = payment.remittance
	let content = build(remittance)
	// letters outside ASCII take more than one byte: a text that is too long is cut until all fits
	while (bytes(content) > MAX_BYTES && !payment.structured && remittance.length > 1) {
		remittance = remittance.slice(0, -1)
		content = build(remittance)
	}
	return content
}

export interface CodeMatrix {
	/** Modules per side, the quiet zone around the code included. */
	size: number
	/** Row by row: true for a dark module. */
	modules: boolean[][]
	/** The version of the QR code, which says how large it is: at most 13 for a payment code. */
	version: number
}

/** The QR code for a content as its dark and light modules. Loads the encoder when first used. */
export async function paymentCodeMatrix(content: string): Promise<CodeMatrix> {
	const { encode } = await import('uqr')
	// error correction level M and at most version 13, as the guidelines ask; four modules of quiet zone
	const code = encode(content, { ecc: 'M', boostEcc: false, maxVersion: 13, border: 4 })
	return { size: code.size, modules: code.data, version: code.version }
}
