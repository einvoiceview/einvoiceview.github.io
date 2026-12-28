// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Cash discount as XRechnung codes it into the payment terms, read into what it comes to.
// The lines are the examples of the XRechnung specification 3.0.2, on BT-20.

import { describe, expect, it } from 'vitest'
import { readCashDiscount } from '../src/core/invoice/skonto.ts'

const due = { value: '226.10', currency: 'EUR' }

describe('cash discount in the payment terms', () => {
	it('reads the offers of the specification and takes the percentage from the amount due', () => {
		expect(readCashDiscount('#SKONTO#TAGE=14#PROZENT=2.25#\n#SKONTO#TAGE=28#PROZENT=1.00#\n', due)).toEqual({
			offers: [
				// 2.25 % of 226.10 are 5.08725
				{ days: '14', percent: '2.25', base: null, discount: '5.09', payable: '221.01' },
				{ days: '28', percent: '1.00', base: null, discount: '2.26', payable: '223.84' },
			],
			text: null,
		})
	})

	it('takes the percentage from the base amount where the line names one', () => {
		const { offers } = readCashDiscount('#SKONTO#TAGE=14#PROZENT=2.25#BASISBETRAG=357.93#', due)
		// 2.25 % of 357.93 are 8.053425; the rest of the amount due is paid in full
		expect(offers).toEqual([{ days: '14', percent: '2.25', base: '357.93', discount: '8.05', payable: '218.05' }])
	})

	it('leaves other lines of the terms as text, in their order', () => {
		const terms = 'Zahlbar innerhalb von 30 Tagen.\r\n#SKONTO#TAGE=14#PROZENT=2.00#\r\nBitte die Rechnungsnummer angeben.'
		expect(readCashDiscount(terms, due)).toEqual({
			offers: [{ days: '14', percent: '2.00', base: null, discount: '4.52', payable: '221.58' }],
			text: 'Zahlbar innerhalb von 30 Tagen.\nBitte die Rechnungsnummer angeben.',
		})
	})

	it('reads only what fits the pattern of the rule BR-DE-18, and leaves the rest as it stands', () => {
		for (const line of ['#SKONTO#TAGE=14#PROZENT=2#', '#SKONTO#TAGE=14#PROZENT=2,00#', '#skonto#TAGE=14#PROZENT=2.00#', 'SKONTO#TAGE=14#PROZENT=2.00#', '#SKONTO#TAGE=14#PROZENT=2.00', '2 % Skonto bei Zahlung in 14 Tagen']) {
			expect(readCashDiscount(line, due)).toEqual({ offers: [], text: line })
		}
	})

	it('names the offer without amounts where the invoice gives no amount due to take it from', () => {
		expect(readCashDiscount('#SKONTO#TAGE=14#PROZENT=2.00#', null).offers).toEqual([{ days: '14', percent: '2.00', base: null, discount: null, payable: null }])
		expect(readCashDiscount('#SKONTO#TAGE=14#PROZENT=2.00#', { value: 'offen', currency: 'EUR' }).offers[0]).toMatchObject({ discount: null, payable: null })
		expect(readCashDiscount(null, due)).toEqual({ offers: [], text: null })
	})
})
