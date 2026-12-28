// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Looks at the details of an invoice that can be judged on their own, apart from the published
// rules and beside the recalculation of the amounts (recalculate.ts):
//
// - the check digits of every IBAN. The rules of EN 16931 have no such check, and XRechnung
//   checks it only for the SEPA payment codes 58 and 59.
// - the check digits of a buyer reference that has the shape of a Leitweg-ID. The rules only ask
//   that a buyer reference is there.
// - the form of the VAT identification numbers of EU member states. The rules only ask that the
//   number starts with a country code.
// - dates that contradict each other: payment due before the invoice was issued, a period that
//   ends before it starts, an invoice dated in the future.
//
// What is found is a remark for the reader, not a breach of a rule: a wrong check digit is a
// typing error to look into, an early due date can be meant.

import { compactIban, ibanChecksumFits, leitwegIdChecksumFits, looksLikeIban, looksLikeLeitwegId, vatIdForm } from '../identifiers.ts'
import type { Invoice, Period } from './model.ts'

export type RemarkKind = 'ibanChecksum' | 'leitwegIdChecksum' | 'vatIdForm' | 'dueBeforeIssue' | 'issueInFuture' | 'periodReversed'

export interface Remark {
	kind: RemarkKind
	/** The value the remark is about, as written. For dates the later-named one: the due date, the end of the period. */
	value: string
	/** For dates the value it contradicts: the issue date, the start of the period. For a VAT number the form its country gives. */
	other: string | null
	/** Whose VAT number, or which account. */
	role: 'seller' | 'buyer' | 'taxRepresentative' | 'paymentAccount' | 'debitedAccount' | null
	/** For the period of a line: the line's identifier. */
	line: string | null
}

export interface Plausibility {
	/** How many details could be looked at. */
	checked: number
	remarks: Remark[]
}

// A day that the calendar has. A date in another form, or one like the 2nd of the 91st month, is
// for the schema and the rules to object to; nothing is concluded from it here.
function isDay(text: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
	if (!match) return false
	const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
	const date = new Date(Date.UTC(year, month - 1, day))
	return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

/**
 * @param today  The current day as YYYY-MM-DD, for the question whether an invoice is dated in the future.
 */
export function checkPlausibility(invoice: Invoice, today: string): Plausibility {
	const remarks: Remark[] = []
	let checked = 0
	const remark = (kind: RemarkKind, value: string, more: Partial<Pick<Remark, 'other' | 'role' | 'line'>> = {}): void => {
		remarks.push({ kind, value, other: more.other ?? null, role: more.role ?? null, line: more.line ?? null })
	}

	// accounts
	const accounts: [string | null, Remark['role']][] = [
		...invoice.payment.creditTransfers.map((transfer): [string | null, Remark['role']] => [transfer.account, 'paymentAccount']),
		[invoice.payment.debitedAccount, 'debitedAccount'],
	]
	for (const [account, role] of accounts) {
		if (account === null || !looksLikeIban(account)) continue
		checked++
		if (!ibanChecksumFits(account)) remark('ibanChecksum', compactIban(account), { role })
	}

	// the buyer reference, where it is a Leitweg-ID by its shape
	const reference = invoice.buyerReference?.trim() ?? ''
	if (looksLikeLeitwegId(reference)) {
		checked++
		if (!leitwegIdChecksumFits(reference)) remark('leitwegIdChecksum', reference)
	}

	// VAT identification numbers
	const parties: [Invoice['seller'], Remark['role']][] = [
		[invoice.seller, 'seller'],
		[invoice.buyer, 'buyer'],
		[invoice.taxRepresentative, 'taxRepresentative'],
	]
	for (const [party, role] of parties) {
		const form = party?.vatId ? vatIdForm(party.vatId) : null
		if (!party?.vatId || form === null) continue
		checked++
		if (!form.fits) remark('vatIdForm', party.vatId.trim(), { role, other: `${form.country} ${form.form}` })
	}

	// dates, where they are written as days
	const issue = invoice.issueDate
	const due = invoice.payment.dueDate
	if (issue !== null && isDay(issue)) {
		if (isDay(today)) {
			checked++
			if (issue > today) remark('issueInFuture', issue, { other: today })
		}
		if (due !== null && isDay(due)) {
			checked++
			if (due < issue) remark('dueBeforeIssue', due, { other: issue })
		}
	}
	const period = (value: Period | null, line: string | null): void => {
		if (!value || value.start === null || value.end === null || !isDay(value.start) || !isDay(value.end)) return
		checked++
		if (value.end < value.start) remark('periodReversed', value.end, { other: value.start, line })
	}
	period(invoice.period, null)
	invoice.lines.forEach((line, index) => period(line.period, line.id ?? String(index + 1)))

	return { checked, remarks }
}
