// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Turns the values of an invoice, which are kept as written in the file, into text for a reader:
// amounts, numbers, dates and codes in the conventions of the page's language. A value that is
// not what it should be (an amount that is no number, a date in an unknown form) is shown as it
// stands rather than dropped.

import type { Address, Amount, Identifier, Period, Quantity } from '../core/invoice/model.ts'

const DECIMAL = /^-?\d+(\.\d+)?$/

// Decimal places that carry information: "168.1250000000" has three.
function significantDecimals(value: string): number {
	const dot = value.indexOf('.')
	return dot < 0 ? 0 : value.slice(dot + 1).replace(/0+$/, '').length
}

export function formatNumber(value: string, locale: string, minimumFractionDigits = 0): string {
	const trimmed = value.trim()
	if (!DECIMAL.test(trimmed)) return value
	const digits = Math.min(Math.max(significantDecimals(trimmed), minimumFractionDigits), 20)
	return new Intl.NumberFormat(locale, { minimumFractionDigits, maximumFractionDigits: digits }).format(
		Number(trimmed),
	)
}

/** An amount with two decimal places, or more where the file gives more, and its currency. */
export function formatAmount(amount: Amount, locale: string): string {
	const trimmed = amount.value.trim()
	if (!DECIMAL.test(trimmed)) return amount.currency ? `${amount.value} ${amount.currency}` : amount.value
	if (amount.currency) {
		try {
			return new Intl.NumberFormat(locale, {
				style: 'currency',
				currency: amount.currency,
				minimumFractionDigits: 2,
				maximumFractionDigits: Math.min(Math.max(significantDecimals(trimmed), 2), 20),
			}).format(Number(trimmed))
		} catch {
			// not a currency code the platform knows
			return `${formatNumber(trimmed, locale, 2)} ${amount.currency}`
		}
	}
	return formatNumber(trimmed, locale, 2)
}

export function formatPercent(value: string, locale: string): string {
	const number = formatNumber(value, locale)
	return locale.startsWith('de') ? `${number} %` : `${number}%`
}

export function formatDate(date: string, locale: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
	if (!match) return date
	const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
	return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(time))
}

export function countryName(code: string, locale: string): string {
	try {
		return new Intl.DisplayNames([locale], { type: 'region' }).of(code.toUpperCase()) ?? code
	} catch {
		return code
	}
}

export function formatIdentifier(identifier: Identifier): string {
	return identifier.scheme ? `${identifier.value} (${identifier.scheme})` : identifier.value
}

/** The texts that formatting needs from the page's language. */
export interface FormatTexts {
	units: Record<string, string>
	periodRange(start: string, end: string): string
	periodFrom(start: string): string
	periodUntil(end: string): string
}

/** The formatting functions bound to one language. */
export interface Format {
	locale: string
	amount(amount: Amount): string
	number(value: string): string
	percent(value: string): string
	date(date: string): string
	period(period: Period): string
	unit(code: string): string
	quantity(quantity: Quantity): string
	country(code: string): string
	identifier(identifier: Identifier): string
	/** The address as the lines it would have on an envelope. */
	addressLines(address: Address): string[]
}

export function createFormat(locale: string, texts: FormatTexts): Format {
	const date = (value: string): string => formatDate(value, locale)
	const unit = (code: string): string => texts.units[code] ?? code
	const country = (code: string): string => countryName(code, locale)
	return {
		locale,
		amount: (amount) => formatAmount(amount, locale),
		number: (value) => formatNumber(value, locale),
		percent: (value) => formatPercent(value, locale),
		date,
		period: (period) => {
			if (period.start !== null && period.start === period.end) return date(period.start)
			if (period.start !== null && period.end !== null) return texts.periodRange(date(period.start), date(period.end))
			if (period.start !== null) return texts.periodFrom(date(period.start))
			return period.end !== null ? texts.periodUntil(date(period.end)) : ''
		},
		unit,
		quantity: (quantity) => {
			const number = formatNumber(quantity.value, locale)
			return quantity.unit ? `${number} ${unit(quantity.unit)}` : number
		},
		country,
		identifier: formatIdentifier,
		addressLines: (address) => {
			const place = [address.postCode, address.city].filter(Boolean).join(' ')
			return [
				...address.lines,
				place,
				address.subdivision ?? '',
				address.country ? country(address.country) : '',
			].filter((line) => line !== '')
		},
	}
}
