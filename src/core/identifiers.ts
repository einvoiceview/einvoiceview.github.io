// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Checks of identifiers that can be made from the identifier alone: whether a check digit fits,
// whether a number has the form its issuer gives it. None of them says that the account, the
// authority or the taxpayer exists; that would need a question to a register, and the viewer
// asks nobody.

/** Letters as numbers, A = 10 to Z = 35, digits as they are: the way ISO 7064 Mod 97-10 reads a text. */
function asDigits(text: string): string {
	let digits = ''
	for (const character of text) {
		const code = character.charCodeAt(0)
		digits += code >= 65 && code <= 90 ? String(code - 55) : character
	}
	return digits
}

const remainder97 = (digits: string): bigint => BigInt(digits) % 97n

// --- IBAN ----------------------------------------------------------------------------------------

/** An account identifier without the spaces it is often written with, in capitals. */
export function compactIban(value: string): string {
	return value.replace(/\s+/g, '').toUpperCase()
}

/**
 * Whether a value has the shape of an IBAN: two letters for the country, two check digits, then
 * 11 to 30 letters and digits. A payment account outside SEPA can be another kind of number,
 * which is not checked as an IBAN.
 */
export function looksLikeIban(value: string): boolean {
	return /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(compactIban(value))
}

/**
 * Whether the check digits of an IBAN fit (ISO 13616): the first four characters are moved to
 * the end, letters are read as numbers, and the remainder of the number divided by 97 is 1.
 * The rule BR-DE-19 of XRechnung computes the same.
 */
export function ibanChecksumFits(value: string): boolean {
	const iban = compactIban(value)
	if (!looksLikeIban(iban)) return false
	return remainder97(asDigits(iban.slice(4) + iban.slice(0, 4))) === 1n
}

// --- Leitweg-ID ----------------------------------------------------------------------------------

// The identifier German public authorities are addressed by in an XRechnung. After "Leitweg-ID
// Formatspezifikation" 2.0.2 of the KoSIT, chapter 2: a coarse address of 2 to 12 digits whose
// first two are a federal state (01 to 16) or the federation (99), optionally a fine address of
// up to 30 letters and digits, and two check digits, the parts joined by "-".
const LEITWEG_ID = /^([0-9]{2,12})(?:-([A-Za-z0-9]{1,30}))?-([0-9]{2})$/

/** Whether a buyer reference has the shape of a Leitweg-ID. Other references are left alone. */
export function looksLikeLeitwegId(value: string): boolean {
	const match = LEITWEG_ID.exec(value.trim())
	if (!match) return false
	const state = Number(match[1]!.slice(0, 2))
	return (state >= 1 && state <= 16) || state === 99
}

/**
 * Whether the check digits of a Leitweg-ID fit (chapter 2.4 of the specification): without the
 * hyphens and with letters read as numbers, the remainder of the number divided by 97 is 1.
 */
export function leitwegIdChecksumFits(value: string): boolean {
	const match = LEITWEG_ID.exec(value.trim())
	if (!match) return false
	return remainder97(asDigits(`${match[1]}${(match[2] ?? '').toUpperCase()}${match[3]}`)) === 1n
}

// --- VAT identification number -------------------------------------------------------------------

// The form of the VAT identification number in each member state, after the leaflet "Aufbau der
// Umsatzsteuer-Identifikationsnummer (USt-IdNr.) in den EU-Mitgliedstaaten" of the German Federal
// Central Tax Office (bzst.de, read on 28.12.2026): what follows the country code. Where the
// leaflet says less than "digits only", the pattern allows what it leaves open.
const VAT_ID_FORMS: Record<string, { pattern: RegExp; form: string }> = {
	AT: { pattern: /^U[0-9A-Z]{8}$/, form: 'U + 8' },
	BE: { pattern: /^[0-9]{10}$/, form: '10' },
	BG: { pattern: /^[0-9]{9,10}$/, form: '9-10' },
	CY: { pattern: /^[0-9A-Z]{8}[A-Z]$/, form: '8 + A' },
	CZ: { pattern: /^[0-9]{8,10}$/, form: '8-10' },
	DE: { pattern: /^[0-9]{9}$/, form: '9' },
	DK: { pattern: /^[0-9]{8}$/, form: '8' },
	EE: { pattern: /^[0-9]{9}$/, form: '9' },
	EL: { pattern: /^[0-9]{9}$/, form: '9' },
	ES: { pattern: /^[0-9A-Z][0-9]{7}[0-9A-Z]$/, form: '9' },
	FI: { pattern: /^[0-9]{8}$/, form: '8' },
	FR: { pattern: /^[0-9A-Z]{2}[0-9]{9}$/, form: '11' },
	HR: { pattern: /^[0-9]{11}$/, form: '11' },
	HU: { pattern: /^[0-9]{8}$/, form: '8' },
	IE: { pattern: /^(?:[0-9][0-9A-Z][0-9]{5}[A-Z]|[0-9]{7}[A-W][A-I])$/, form: '8-9' },
	IT: { pattern: /^[0-9]{11}$/, form: '11' },
	LT: { pattern: /^(?:[0-9]{9}|[0-9]{12})$/, form: '9/12' },
	LU: { pattern: /^[0-9]{8}$/, form: '8' },
	LV: { pattern: /^[0-9]{11}$/, form: '11' },
	MT: { pattern: /^[0-9]{8}$/, form: '8' },
	NL: { pattern: /^[0-9A-Z+*]{12}$/, form: '12' },
	PL: { pattern: /^[0-9]{10}$/, form: '10' },
	PT: { pattern: /^[0-9]{9}$/, form: '9' },
	RO: { pattern: /^[1-9][0-9]{0,9}$/, form: '1-10' },
	SE: { pattern: /^[0-9]{10}01$/, form: '10 + 01' },
	SI: { pattern: /^[0-9]{8}$/, form: '8' },
	SK: { pattern: /^[0-9]{10}$/, form: '10' },
	XI: { pattern: /^(?:[0-9]{9}|[0-9]{12}|(?:GD|HA)[0-9]{3})$/, form: '9/12' },
}

export interface VatIdForm {
	/** The country code the number starts with. */
	country: string
	/** Whether what follows has the form the member state gives its numbers. */
	fits: boolean
	/** How many characters follow the country code in that member state, as a short text: "9", "9-10", "U + 8". */
	form: string
}

/**
 * Compares a VAT identification number with the form of its member state. Null for a number of
 * a country the leaflet does not cover (any outside the EU), which is not judged.
 */
export function vatIdForm(value: string): VatIdForm | null {
	const compact = value.replace(/[\s.]+/g, '').toUpperCase()
	const country = compact.slice(0, 2)
	const known = VAT_ID_FORMS[country]
	if (!known) return null
	return { country, fits: known.pattern.test(compact.slice(2)), form: known.form }
}
