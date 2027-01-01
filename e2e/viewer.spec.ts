// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'
import jsQR from 'jsqr'
import { buildPdf } from '../tests/helpers/pdf.ts'
import { catalogue, despatchAdvice, orderCancellation, orderResponse } from '../tests/helpers/family.ts'
import { pairedCiiInvoice, pairedUblInvoice } from '../tests/helpers/invoices.ts'
import { fullUblOrder, orderX } from '../tests/helpers/orders.ts'
import { en16931Invoice, extendedInvoice, minimumInvoice } from '../tests/helpers/profiles.ts'
import { ciiInvoice, ublDocument, ublOrder, zugferd1Invoice } from '../tests/helpers/samples.ts'

// Everything the browser complains about: script errors and refusals by the site's own policy.
function watchProblems(page: Page): string[] {
	const problems: string[] = []
	page.on('pageerror', (error) => problems.push(String(error)))
	page.on('console', (message) => {
		if (message.type() === 'error') problems.push(message.text())
	})
	return problems
}

function xmlFile(name: string, content: string) {
	return { name, mimeType: 'text/xml', buffer: Buffer.from(content) }
}

test('an XML invoice is recognized and shown as outline and as XML', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('E-Rechnung öffnen, lesen und prüfen')

	const invoice = ciiInvoice('urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended')
	await page.locator('input[type=file]').setInputFiles(xmlFile('rechnung.xml', invoice))

	const summary = page.locator('.summary')
	await expect(summary).toContainText('Rechnung')
	await expect(summary).toContainText('ZUGFeRD 2 / Factur-X EXTENDED')
	await expect(summary).toContainText('urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended')

	// an invoice opens as a document; outline and XML are the other two tabs
	await expect(page.locator('.doc .party-name').first()).toHaveText('Beispiel Lieferant GmbH')
	await page.getByRole('tab', { name: 'Gliederung' }).click()
	await expect(page.locator('.outline-tree')).toContainText('Beispiel Lieferant GmbH')

	await page.getByRole('tab', { name: 'XML' }).click()
	await expect(page.locator('.source-code')).toContainText('<ram:Name>Muster Kunde AG</ram:Name>')

	expect(problems).toEqual([])
})

test('an invoice is laid out as a document, with field numbers and attachments on request', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	await page.locator('input[type=file]').setInputFiles(xmlFile('xrechnung.xml', pairedUblInvoice))

	const document = page.locator('.doc')
	await expect(document.locator('.doc-type')).toHaveText('Rechnung')
	await expect(document.locator('.doc-number')).toHaveText('R-2026-0815')
	await expect(document.locator('.doc-facts')).toContainText('31.12.2026')
	await expect(document.locator('.party-name').nth(0)).toHaveText('Beispiel Lieferant GmbH')
	await expect(document.locator('.party-name').nth(1)).toHaveText('Muster Kunde AG')
	await expect(document.locator('.line-name')).toHaveText(['Beratung', 'Handbuch'])
	await expect(document.locator('.total-final')).toContainText('Zahlbetrag')
	await expect(document.locator('.total-final')).toContainText(/226,10\s€/)
	await expect(document).toContainText('DE02120300000000202051')

	// the numbers of the business terms stay out of the way until they are asked for
	await expect(document.locator('.term')).toHaveCount(0)
	await page.getByLabel('Feldnummern anzeigen').check()
	await expect(document.locator('.doc-number .term')).toHaveText('BT-1')
	await expect(document.locator('.total-final .term')).toHaveText('BT-115')

	const download = page.waitForEvent('download')
	await document.locator('.attachments').getByRole('button', { name: 'Herunterladen' }).click()
	expect((await download).suggestedFilename()).toBe('nachweis.txt')

	expect(problems).toEqual([])
})

test('a PDF lists every embedded file and shows the order among them', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')

	const pdf = buildPdf(
		[
			{ name: 'A-2026-0042_ubl_bis3.xml', content: fullUblOrder },
			{ name: 'A-2026-0042.txt', content: 'plain text' },
		],
		{ nestedNameTree: true },
	)
	await page
		.locator('input[type=file]')
		.setInputFiles({ name: 'angebot.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) })

	const entries = page.locator('.entry')
	await expect(entries).toHaveCount(2)
	await expect(entries.nth(0)).toContainText('A-2026-0042.txt')
	await expect(entries.nth(0)).toContainText('Keine XML-Datei')
	await expect(entries.nth(1)).toContainText('A-2026-0042_ubl_bis3.xml')
	await expect(entries.nth(1)).toContainText('Bestellung, Peppol BIS 3 (order)')

	// the order is shown at once, although it is the second file and has no standard name
	await expect(page.locator('.summary-kind')).toHaveText('Bestellung')

	// and it is laid out as a document, like an invoice
	const order = page.locator('.doc')
	await expect(order.locator('.doc-type')).toHaveText('Bestellung')
	await expect(order.locator('.doc-number')).toHaveText('A-2026-0042')
	await expect(order.locator('.doc-facts')).toContainText('31.12.2026')
	await expect(order.locator('.party-name')).toHaveText(['Beispiel Lieferant GmbH', 'Muster Kunde AG'])
	await expect(order.locator('.line-name')).toHaveText(['Beispielartikel', 'Montage'])
	await expect(order.locator('.line-adjustment').first()).toContainText('Nachlass, Rabatt')
	await expect(order.locator('.total-final')).toContainText(/321,30\s€/)
	// an order has no term numbers, so there is nothing to switch on
	await expect(order.getByLabel('Feldnummern anzeigen')).toHaveCount(0)

	await page.getByRole('tab', { name: 'Gliederung' }).click()
	await expect(page.locator('.outline-tree')).toContainText('Beispielartikel')

	const download = page.waitForEvent('download')
	await entries.nth(1).getByRole('button', { name: 'Herunterladen' }).click()
	expect((await download).suggestedFilename()).toBe('A-2026-0042_ubl_bis3.xml')

	expect(problems).toEqual([])
})

test('the other documents of the order family open as documents too', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	const input = page.locator('input[type=file]')
	const document = page.locator('.doc')

	await input.setInputFiles(xmlFile('antwort.xml', orderResponse))
	await expect(document.locator('.doc-type')).toHaveText('Bestellantwort')
	await expect(document.locator('.doc-facts')).toContainText('Bestellung unter Vorbehalt angenommen')
	// the buyer is named by an identifier only, and that is what heads it
	await expect(document.locator('.party-name')).toHaveText(['Beispiel Lieferant GmbH', '4012345000009 (0088)'])
	await expect(document).toContainText('Ersatzartikel')

	await input.setInputFiles(xmlFile('lieferavis.xml', despatchAdvice))
	await expect(document.locator('.doc-type')).toHaveText('Lieferavis')
	await expect(document.locator('.doc-number')).toHaveText('LA-2026-0100')
	await expect(document).toContainText('TR-998877')
	await expect(document.locator('.line-name')).toHaveText(['Montagesatz Plus'])

	await input.setInputFiles(xmlFile('katalog.xml', catalogue))
	await expect(document.locator('.doc-type').first()).toHaveText('Katalog')
	await expect(document.locator('.doc-number')).toHaveText('Frühjahrskatalog 2027')
	await expect(document).toContainText('Mindestbestellmenge')

	expect(problems).toEqual([])
})

test('an invoice can be checked against the published rules', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	await page.locator('input[type=file]').setInputFiles(xmlFile('xrechnung.xml', pairedUblInvoice))

	// the check starts when its tab is opened, and loads the engine and the rules only then
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	const summary = page.locator('.check-rules')
	await expect(summary).toContainText('2 Fehler', { timeout: 30_000 })
	await expect(summary).toContainText('EN 16931, Regeln 1.3.17.1 (982 Prüfungen)')
	await expect(summary).toContainText('XRechnung 3.0, Regeln 2.6.0 (77 Prüfungen)')
	await expect(summary).toContainText('Geprüft gegen XML-Schema UBL 2.1; EN 16931')

	// the invented invoice breaks two rules: the type of its attachment and the missing business process
	await expect(page.locator('.finding-id')).toHaveText(['BR-CL-24', 'PEPPOL-EN16931-R001'])
	await expect(page.locator('.rule-findings .finding').first()).toContainText('/Invoice/cac:AdditionalDocumentReference')

	// the number of a rule leads to the page OpenPeppol has for it, in a new tab and without saying where from
	const ruleLinks = page.locator('a.finding-id')
	await expect(ruleLinks).toHaveText(['BR-CL-24', 'PEPPOL-EN16931-R001'])
	await expect(ruleLinks.nth(0)).toHaveAttribute('href', 'https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-tc434/BR-CL-24/')
	await expect(ruleLinks.nth(1)).toHaveAttribute('href', 'https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-peppol/PEPPOL-EN16931-R001/')
	await expect(ruleLinks.nth(1)).toHaveAttribute('target', '_blank')
	await expect(ruleLinks.nth(1)).toHaveAttribute('rel', 'noopener noreferrer')
	await expect(ruleLinks.nth(1)).toHaveAttribute('title', 'Beschreibung dieser Regel bei OpenPeppol')
	await expect(page.locator('.check-links')).toHaveText(
		'Die Nummer einer Regel führt zu ihrer Beschreibung bei OpenPeppol (docs.peppol.eu), wo es dort eine Seite für sie gibt.',
	)
	// and the name of a rule set to the documentation of its publisher
	await expect(summary.getByRole('link', { name: /^XRechnung 3\.0/ })).toHaveAttribute('href', 'https://xeinkauf.de/xrechnung/')
	await expect(summary.getByRole('link', { name: /^EN 16931/ })).toHaveAttribute('href', 'https://github.com/ConnectingEurope/eInvoicing-EN16931')

	// coming back to the tab shows the same result without checking again
	await page.getByRole('tab', { name: 'Beleg' }).click()
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(summary).toContainText('2 Fehler')

	// a date in the wrong form breaks the XML schema, which is checked first and named with its line
	const wrongDate = pairedUblInvoice.replace('<cbc:IssueDate>2026-12-01</cbc:IssueDate>', '<cbc:IssueDate>01.12.2026</cbc:IssueDate>')
	await page.locator('input[type=file]').setInputFiles(xmlFile('falsches-datum.xml', wrongDate))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	const schema = page.locator('.schema-findings')
	await expect(schema).toContainText('Zeile 5', { timeout: 30_000 })
	await expect(schema).toContainText("Element 'cbc:IssueDate': '01.12.2026' is not a valid value of the atomic type 'xs:date'.")

	// an order of Peppol BIS: its amounts are recalculated, then it is checked against Peppol's rules
	// for an order. The invented one has two elements an order of Peppol does not know.
	await page.locator('input[type=file]').setInputFiles(xmlFile('order.xml', fullUblOrder))
	await expect(page.locator('.doc-type')).toHaveText('Bestellung')
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(page.locator('.recalculation .check-result')).toHaveText(/^Alle \d+ nachgerechneten Beträge stimmen\.$/)
	await expect(summary).toContainText('2 Fehler', { timeout: 30_000 })
	await expect(summary.locator('.check-scope').first()).toHaveText('Geprüft gegen XML-Schema UBL 2.1; Peppol BIS 3 Order, Regeln 3.0.17 (330 Prüfungen).')
	await expect(page.locator('.finding-id')).toHaveText(['PEPPOL-T01-B07204', 'PEPPOL-T01-B21702'])
	await expect(page.locator('.rule-findings .finding').first()).toContainText('/Order/cac:SellerSupplierParty/cac:Party/cac:PartyTaxScheme')
	await expect(page.locator('a.finding-id').first()).toHaveAttribute('href', 'https://docs.peppol.eu/poacc/upgrade-3/rules/PEPPOL-T01-B07204/')
	await expect(summary.getByRole('link')).toHaveAttribute('href', 'https://docs.peppol.eu/poacc/upgrade-3/')
	await expect(page.locator('.validation .notice')).toHaveCount(0)
	await expect(page.locator('.plausibility')).toHaveCount(0)

	// a document without amounts is checked against its rules, with nothing to recalculate
	await page.locator('input[type=file]').setInputFiles(xmlFile('lieferavis.xml', despatchAdvice))
	await expect(page.locator('.doc-type')).toHaveText('Lieferavis')
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(summary).toContainText('7 Fehler', { timeout: 30_000 })
	await expect(summary).toContainText('Peppol BIS 3 Despatch Advice, Regeln 3.0.17 (210 Prüfungen)')
	await expect(page.locator('.recalculation')).toHaveCount(0)

	// a document the viewer has neither amounts nor rules for has no check at all
	await page.locator('input[type=file]').setInputFiles(xmlFile('mahnung.xml', ublDocument('Reminder')))
	await expect(page.locator('.file-name')).toHaveText('mahnung.xml')
	await expect(page.getByRole('tab', { name: 'Prüfung' })).toHaveCount(0)

	expect(problems).toEqual([])
})

test('a ZUGFeRD invoice is checked against the schema and the rules of its profile', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')

	// EXTENDED, the profile outside the standard that ERP systems write most
	await page.locator('input[type=file]').setInputFiles(xmlFile('extended.xml', extendedInvoice))
	await expect(page.locator('.summary')).toContainText('ZUGFeRD 2 / Factur-X EXTENDED')
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	const summary = page.locator('.check-rules')
	await expect(summary).toContainText('Kein Verstoß gegen die geprüften Regeln gefunden.', { timeout: 30_000 })
	await expect(summary.locator('.check-scope').first()).toHaveText(
		'Geprüft gegen XML-Schema ZUGFeRD / Factur-X EXTENDED 2.6.0 / 1.10.0; ZUGFeRD / Factur-X EXTENDED, Regeln 2.6.0 / 1.10.0 (1554 Prüfungen).',
	)
	await expect(page.locator('.validation .notice')).toHaveCount(0)

	// a total that is one euro off breaks the rules the profile has for the amounts
	const wrongTotal = extendedInvoice.replace('<ram:GrandTotalAmount>226.10', '<ram:GrandTotalAmount>227.10')
	await page.locator('input[type=file]').setInputFiles(xmlFile('extended-falsch.xml', wrongTotal))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(summary).toContainText('2 Fehler', { timeout: 30_000 })
	await expect(page.locator('.finding-id')).toHaveText(['BR-FXEXT-CO-15', 'BR-FXEXT-CO-16'])
	// Factur-X has no pages for its own rules: their numbers are no links, the name of the rule set is one
	await expect(page.locator('a.finding-id')).toHaveCount(0)
	await expect(page.locator('.check-links')).toHaveCount(0)
	await expect(summary.getByRole('link', { name: /EXTENDED/ })).toHaveAttribute('href', 'https://www.ferd-net.de/standards/zugferd')

	// the same mistake in the profile EN 16931 breaks two rules of the standard. OpenPeppol describes
	// them for UBL, this invoice is a Cross Industry Invoice: the link says so, and the line below
	const wrongStandard = en16931Invoice.replace('<ram:GrandTotalAmount>226.10', '<ram:GrandTotalAmount>227.10')
	await page.locator('input[type=file]').setInputFiles(xmlFile('standard-falsch.xml', wrongStandard))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(page.locator('a.finding-id')).toHaveText(['BR-CO-15', 'BR-CO-16'], { timeout: 30_000 })
	await expect(page.locator('a.finding-id').first()).toHaveAttribute('href', 'https://docs.peppol.eu/poacc/billing/3.0/rules/ubl-tc434/BR-CO-15/')
	await expect(page.locator('a.finding-id').first()).toHaveAttribute('title', 'Beschreibung dieser Regel bei OpenPeppol (dort mit den Stellen in UBL)')
	await expect(page.locator('.check-links')).toContainText('Die Seiten dort beschreiben die Regeln für UBL')

	// a currency that is in no list: the rules look it up in the code list of the profile
	const wrongCurrency = minimumInvoice.replace('<ram:InvoiceCurrencyCode>EUR', '<ram:InvoiceCurrencyCode>EUX')
	await page.locator('input[type=file]').setInputFiles(xmlFile('minimum-waehrung.xml', wrongCurrency))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(page.locator('.rule-findings .finding-message').first()).toHaveText("Value of 'ram:InvoiceCurrencyCode' is not allowed.", { timeout: 30_000 })
	await expect(summary).toContainText('ZUGFeRD / Factur-X MINIMUM, Regeln 2.6.0 / 1.10.0 (67 Prüfungen)')

	// MINIMUM has no place for a postcode: the schema of the profile says so, with the line
	const postcode = minimumInvoice.replace('<ram:CountryID>DE</ram:CountryID>', '<ram:PostcodeCode>12345</ram:PostcodeCode><ram:CountryID>DE</ram:CountryID>')
	await page.locator('input[type=file]').setInputFiles(xmlFile('minimum-plz.xml', postcode))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	const schema = page.locator('.schema-findings')
	await expect(schema).toContainText('Zeile 15', { timeout: 30_000 })
	await expect(schema).toContainText("Element 'ram:PostcodeCode': This element is not expected. Expected is ( ram:CountryID ).")
	await expect(page.locator('.finding-fatal .finding-id').first()).toHaveText('XML-Schema ZUGFeRD / Factur-X MINIMUM 2.6.0 / 1.10.0')

	expect(problems).toEqual([])
})

test('orders are checked against the rules of Peppol and Order-X, old invoices against those of ZUGFeRD 1.0', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	const summary = page.locator('.check-rules')
	const scope = summary.locator('.check-scope').first()
	const open = async (name: string, content: string) => {
		await page.locator('input[type=file]').setInputFiles(xmlFile(name, content))
		await expect(page.locator('.file-name')).toHaveText(name)
		await page.getByRole('tab', { name: 'Prüfung' }).click()
	}

	// a Peppol order whose second line has the number of the first: the rule that asks for it uses a key
	await open('bestellung-doppelt.xml', fullUblOrder.replace('<cbc:ID>2</cbc:ID>', '<cbc:ID>1</cbc:ID>'))
	await expect(summary).toContainText('3 Fehler', { timeout: 30_000 })
	await expect(scope).toHaveText('Geprüft gegen XML-Schema UBL 2.1; Peppol BIS 3 Order, Regeln 3.0.17 (330 Prüfungen).')
	await expect(page.locator('.finding-id')).toHaveText(['PEPPOL-T01-B07204', 'PEPPOL-T01-B21702', 'PEPPOL-T01-R001'])
	await expect(page.locator('.rule-findings .finding').last()).toContainText('unique within the order')

	// an order cancellation: Peppol defines it on UBL 2.3
	await open('storno.xml', orderCancellation)
	await expect(scope).toHaveText('Geprüft gegen XML-Schema UBL 2.3; Peppol BIS 3 Order Cancellation, Regeln 3.0.17 (108 Prüfungen).', { timeout: 30_000 })

	// a Peppol invoice: the rules of the standard, then those of Peppol
	await open(
		'peppol-rechnung.xml',
		pairedUblInvoice.replace('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0', 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0'),
	)
	await expect(scope).toHaveText(
		'Geprüft gegen XML-Schema UBL 2.1; EN 16931, Regeln 1.3.17.1 (982 Prüfungen); Peppol BIS Billing 3.0, Regeln 3.0.22 (165 Prüfungen).',
		{ timeout: 30_000 },
	)
	await expect(page.locator('.finding-id')).toHaveText(['BR-CL-24', 'PEPPOL-EN16931-CL001', 'PEPPOL-EN16931-CL008', 'PEPPOL-EN16931-R001', 'PEPPOL-EN16931-R007'])

	// an Order-X order: its rules have no numbers, so a finding stands under its wording alone
	await open('order-x.xml', orderX)
	await expect(summary).toContainText('1 Fehler', { timeout: 30_000 })
	await expect(scope).toHaveText('Geprüft gegen XML-Schema Order-X COMFORT 1.0; Order-X COMFORT, Regeln 1.0 (124 Prüfungen).')
	await expect(page.locator('.rule-findings .finding-message')).toHaveText(["Element 'ram:PostalTradeAddress' must occur exactly 1 times."])
	await expect(page.locator('.rule-findings .finding-id')).toHaveCount(0)

	// a ZUGFeRD 1.0 invoice that is cut short: the schema says so, and two rules
	await open('zugferd1.xml', zugferd1Invoice())
	await expect(summary).toContainText('3 Fehler', { timeout: 30_000 })
	await expect(scope).toHaveText('Geprüft gegen XML-Schema ZUGFeRD 1.0; ZUGFeRD 1.0, Regeln 1.0 (4235 Prüfungen).')
	await expect(page.locator('.schema-findings')).toContainText('Missing child element(s). Expected is ( rsm:SpecifiedSupplyChainTradeTransaction ).')
	await expect(page.locator('.rule-findings .finding-message')).toHaveText(["Element 'ram:IssueDateTime' must occur exactly 1 times.", "Element 'ram:Name' must occur exactly 1 times."])

	expect(problems).toEqual([])
})

test('the check starts by itself, and its tab says how many errors and warnings there are', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	const tab = page.getByRole('tab', { name: 'Prüfung' })

	// an invoice that breaks two rules: the number is there without the tab being opened
	await page.locator('input[type=file]').setInputFiles(xmlFile('xrechnung.xml', pairedUblInvoice))
	await expect(tab).toHaveText('Prüfung (2)', { timeout: 30_000 })
	await expect(tab).toHaveAttribute('title', '2 Fehler und Warnungen')
	await expect(tab).toHaveAttribute('aria-selected', 'false')
	await expect(page.locator('.validation')).toHaveCount(0)
	// opened, the tab shows the result at once: nothing is checked a second time
	await tab.click()
	await expect(page.locator('.check-rules')).toContainText('2 Fehler')
	await expect(page.locator('.finding-id')).toHaveText(['BR-CL-24', 'PEPPOL-EN16931-R001'])

	// an invoice without a fault
	await page.locator('input[type=file]').setInputFiles(xmlFile('extended.xml', extendedInvoice))
	await expect(tab).toHaveText('Prüfung (0)', { timeout: 30_000 })
	await expect(tab).toHaveAttribute('title', 'Keine Fehler und keine Warnungen')

	// the number adds up all the tab lists: here one amount that does not follow, two rules broken
	// as errors and one as a warning. (The samples are offered while no file is open.)
	await page.reload()
	await page.locator('.drop-samples').getByRole('button', { name: 'Rechnung mit Fehlern' }).click()
	await expect(tab).toHaveText('Prüfung (4)', { timeout: 30_000 })
	await expect(page.locator('.difference')).toHaveCount(1)
	await expect(page.locator('.check-rules')).toContainText('2 Fehler, 1 Warnung')

	// an order, with the rules of Peppol
	await page.locator('input[type=file]').setInputFiles(xmlFile('order.xml', fullUblOrder))
	await expect(tab).toHaveText('Prüfung (2)', { timeout: 30_000 })

	// the English page says the same in English
	await page.goto('./en/')
	await page.locator('input[type=file]').setInputFiles(xmlFile('xrechnung.xml', pairedUblInvoice))
	const check = page.getByRole('tab', { name: 'Check' })
	await expect(check).toHaveText('Check (2)', { timeout: 30_000 })
	await expect(check).toHaveAttribute('title', '2 errors and warnings')

	expect(problems).toEqual([])
})

test('in an XRechnung a broken rule is as serious as the KoSIT validator makes it', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	// a unit code that no code list has: an error to the rules of EN 16931, a warning in an XRechnung
	const strangeUnit = pairedUblInvoice.replaceAll('unitCode="C62"', 'unitCode="QQQ"')
	await page.locator('input[type=file]').setInputFiles(xmlFile('einheit.xml', strangeUnit))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	const summary = page.locator('.check-rules')
	await expect(summary).toContainText('2 Fehler, 1 Warnung', { timeout: 30_000 })
	await expect(summary).toContainText(
		'Fehler, Warnungen und Hinweise sind so eingestuft wie im Validator der KoSIT: Konfiguration XRechnung 3.0.2 vom 31.08.2026, Szenario „EN16931 XRechnung (UBL Invoice)“.',
	)
	const unit = page.locator('.finding', { hasText: 'BR-CL-23' })
	await expect(unit.locator('.finding-severity')).toHaveText('Warnung')
	await expect(unit.locator('.finding-published')).toHaveText('laut Regeldatei: Fehler')
	// a finding the configuration says nothing about carries no such note
	await expect(page.locator('.finding', { hasText: 'BR-CL-24' }).locator('.finding-published')).toHaveCount(0)

	// the same invoice as plain EN 16931: the unit code is the error the rule file makes it, and no configuration is named
	const plain = strangeUnit.replace('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0', 'urn:cen.eu:en16931:2017')
	await page.locator('input[type=file]').setInputFiles(xmlFile('einheit-en16931.xml', plain))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(summary).toContainText('EN 16931, Regeln 1.3.17.1', { timeout: 30_000 })
	await expect(page.locator('.finding', { hasText: 'BR-CL-23' }).locator('.finding-severity')).toHaveText('Fehler')
	await expect(page.locator('.check-levels')).toHaveCount(0)
	await expect(page.locator('.finding-published')).toHaveCount(0)
	expect(problems).toEqual([])
})

test('the viewer recalculates an invoice itself and finds cents the rules let pass', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	// the VAT three cents too high, and every total follows it: no rule of EN 16931 objects
	const cents = pairedUblInvoice.replaceAll('>36.10<', '>36.13<').replaceAll('>226.10<', '>226.13<')
	await page.locator('input[type=file]').setInputFiles(xmlFile('cent.xml', cents))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	const recalculation = page.locator('.recalculation')
	// the recalculation needs no download and is there at once
	await expect(recalculation.locator('.check-result')).toHaveText('1 von 10 nachgerechneten Beträgen weicht ab.')
	const difference = recalculation.locator('.difference')
	await expect(difference).toHaveCount(1)
	await expect(difference.locator('.finding-severity')).toHaveText('Umsatzsteuer 19 %')
	await expect(difference.locator('dd')).toHaveText(['36,13 €', '36,10 €', '+0,03 €'])
	await expect(difference).toContainText('Bemessungsgrundlage × Steuersatz, einmal gerundet')
	// the rules find what they found without the cents, and nothing about the VAT
	await expect(page.locator('.check-rules')).toContainText('2 Fehler', { timeout: 30_000 })
	await expect(page.locator('.finding-id')).toHaveText(['BR-CL-24', 'PEPPOL-EN16931-R001'])

	// the invoice as it was: every amount follows
	await page.locator('input[type=file]').setInputFiles(xmlFile('recht.xml', pairedUblInvoice))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(page.locator('.recalculation .check-result')).toHaveText('Alle 10 nachgerechneten Beträge stimmen.')
	await expect(page.locator('.difference')).toHaveCount(0)
	// and so are its identifiers and dates: an IBAN, a Leitweg-ID, two VAT numbers, three dates
	await expect(page.locator('.plausibility .check-result')).toHaveText('Alle 7 geprüften Angaben sind unauffällig.')
	await expect(page.locator('.remark')).toHaveCount(0)

	// one digit of the IBAN wrong, the check digits of the Leitweg-ID wrong, a VAT number one digit short, due before issued
	const typos = pairedUblInvoice
		.replace('DE02120300000000202051', 'DE02120300000000202052')
		.replace('04011000-12345-03', '04011000-12345-34')
		.replace('<cbc:CompanyID>DE123456789</cbc:CompanyID>', '<cbc:CompanyID>DE12345678</cbc:CompanyID>')
		.replace('<cbc:DueDate>2026-12-31</cbc:DueDate>', '<cbc:DueDate>2026-11-30</cbc:DueDate>')
	await page.locator('input[type=file]').setInputFiles(xmlFile('tippfehler.xml', typos))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(page.locator('.plausibility .check-result')).toHaveText('4 von 7 geprüften Angaben fallen auf.')
	await expect(page.locator('.remark .finding-severity')).toHaveText([
		'IBAN: Zahlungskonto',
		'Leitweg-ID in der Käuferreferenz',
		'Umsatzsteuer-Identifikationsnummer: Verkäufer',
		'Fälligkeit',
	])
	await expect(page.locator('.remark .finding-message')).toHaveText([
		'DE02120300000000202052: Die Prüfziffern passen nicht zum Rest der Nummer.',
		'04011000-12345-34: Die Prüfziffern passen nicht zum Rest der Kennung.',
		'DE12345678: hat nicht die Form, die Deutschland seinen Nummern gibt.',
		'Fällig am 30.11.2026, ausgestellt am 01.12.2026: Die Fälligkeit liegt vor dem Rechnungsdatum.',
	])

	// an invoice the viewer has no rules for is recalculated all the same, as far as it stands on its own
	// (the revised standard of 2026, whose rules are not those of 2017)
	await page.locator('input[type=file]').setInputFiles(xmlFile('norm-2026.xml', pairedCiiInvoice.replace('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0', 'urn:cen.eu:en16931:2026')))
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(page.locator('.recalculation .check-result')).toHaveText('Alle 5 nachgerechneten Beträge stimmen.')
	await expect(page.locator('.recalculation .check-scope')).toContainText('was sich bei diesem Dokument für sich prüfen lässt')
	await expect(page.locator('.validation .notice')).toHaveText('Gegen XML-Schema und veröffentlichte Regeln ist dieses Dokument nicht geprüft. Der Viewer hat die Regeln von EN 16931, XRechnung 3.0, ZUGFeRD, Factur-X, Order-X und Peppol BIS 3, aber keine für „EN 16931 (2026)“. Geprüft ist, was oben steht.')
	await expect(page.locator('.check-rules')).toHaveCount(0)
	expect(problems).toEqual([])
})

test('an invoice that can be paid by credit transfer shows a QR code a banking app reads', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	await page.locator('input[type=file]').setInputFiles(xmlFile('rechnung.xml', pairedUblInvoice))
	const code = page.locator('.pay-code')
	await expect(code.locator('svg')).toBeVisible()
	// beside the code stands what it holds, to compare with what the app shows
	await expect(code.locator('dd')).toHaveText(['Beispiel Lieferant GmbH', 'DE02 1203 0000 0000 2020 51', 'BYLADEM1001', '226,10 €', 'R-2026-0815'])
	await expect(code).toContainText('Prüfen Sie die Angaben in Ihrer App, bevor Sie die Zahlung freigeben.')

	// the code as it is drawn on the page, read by a decoder: it says what the guidelines of the payments council ask for
	const size = Number((await code.locator('svg').getAttribute('viewBox'))!.split(' ')[2])
	const drawn = (await code.locator('path').getAttribute('d'))!
	const scale = 4
	const side = size * scale
	const pixels = new Uint8ClampedArray(side * side * 4).fill(255)
	for (const [, x, y] of drawn.matchAll(/M(\d+),(\d+)h1v1h-1z/g)) {
		for (let dy = 0; dy < scale; dy++) {
			for (let dx = 0; dx < scale; dx++) pixels.set([0, 0, 0, 255], ((Number(y) * scale + dy) * side + Number(x) * scale + dx) * 4)
		}
	}
	const read = jsQR(pixels, side, side)
	expect(read).not.toBeNull()
	expect(new TextDecoder().decode(new Uint8Array(read!.binaryData)).split('\n')).toEqual([
		'BCD',
		'002',
		'1',
		'SCT',
		'BYLADEM1001',
		'Beispiel Lieferant GmbH',
		'DE02120300000000202051',
		'EUR226.10',
		'',
		'',
		'R-2026-0815',
	])
	expect(read!.version).toBeLessThanOrEqual(13)

	// on paper the code is left out: it is the viewer's, not the invoice's
	await page.emulateMedia({ media: 'print' })
	await expect(code).toBeHidden()
	await page.emulateMedia({ media: 'screen' })

	// an IBAN whose check digits do not fit gets no code
	await page.locator('input[type=file]').setInputFiles(xmlFile('falsche-iban.xml', pairedUblInvoice.replace('DE02120300000000202051', 'DE02120300000000202052')))
	await expect(page.locator('.doc-number')).toContainText('R-2026-0815')
	await expect(page.locator('.pay-code')).toHaveCount(0)

	// the viewer's own sample is not to be paid by anybody: it says so in place of the code
	await page.locator('.drop').getByRole('button', { name: 'Andere Datei öffnen' }).waitFor()
	await page.reload()
	await page.locator('.drop-samples').getByRole('button', { name: 'XRechnung' }).click()
	await expect(page.locator('.doc-number')).toContainText('R-2026-0815')
	await expect(page.locator('.pay-code')).toHaveCount(0)
	await expect(page.locator('.pay-code-sample')).toContainText('Für die Beispielrechnung zeigt er ihn nicht, damit niemand sie versehentlich bezahlt.')
	expect(problems).toEqual([])
})

test('a visitor without a file can load three samples, and each is what its button says', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	const samples = page.locator('.drop-samples')
	await expect(samples.getByRole('button')).toHaveText(['XRechnung', 'ZUGFeRD (PDF)', 'Rechnung mit Fehlern'])

	// the XRechnung: shown as a document, and the check finds nothing
	await samples.getByRole('button', { name: 'XRechnung' }).click()
	await expect(page.locator('.file-name')).toHaveText('beispiel-xrechnung.xml')
	await expect(page.locator('.doc-type')).toHaveText('Rechnung')
	await expect(page.locator('.doc-number')).toContainText('R-2026-0815')
	// its cash discount, coded in the payment terms, stands there in words with what it comes to
	await expect(page.locator('.doc')).toContainText('2 % bei Zahlung innerhalb von 14 Tagen: 4,52 € Abzug, zu zahlen 221,58 €')
	await expect(page.locator('.doc')).toContainText('Zahlbar innerhalb von 30 Tagen.')
	await expect(page.locator('.doc')).not.toContainText('#SKONTO#')
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(page.locator('.check-rules')).toContainText('Kein Verstoß gegen die geprüften Regeln gefunden.', { timeout: 30_000 })
	// the result says what it is worth
	await expect(page.locator('.check-disclaimer')).toHaveText(
		'Das Ergebnis ist eine Hilfe ohne Gewähr und ersetzt keine steuerliche oder rechtliche Beratung.',
	)

	// the ZUGFeRD sample is a PDF: its embedded file is listed and shown as the invoice
	await page.reload()
	await page.locator('.drop-samples').getByRole('button', { name: 'ZUGFeRD (PDF)' }).click()
	await expect(page.locator('.file-name')).toHaveText('beispiel-zugferd.pdf')
	await expect(page.locator('.entries')).toContainText('factur-x.xml')
	await expect(page.locator('.doc-number')).toContainText('R-2026-0815')
	await page.getByRole('tab', { name: 'Prüfung' }).click()
	await expect(page.locator('.check-rules')).toContainText('Kein Verstoß gegen die geprüften Regeln gefunden.', { timeout: 30_000 })
	// it is under the standard and of the ZUGFeRD profile EN 16931: both schemas and both rule sets
	await expect(page.locator('.check-rules .check-scope').first()).toHaveText(
		'Geprüft gegen XML-Schema UN/CEFACT CII D16B; XML-Schema ZUGFeRD / Factur-X EN 16931 2.6.0 / 1.10.0; EN 16931, Regeln 1.3.17.1 (810 Prüfungen); ZUGFeRD / Factur-X EN 16931, Regeln 2.6.0 / 1.10.0 (629 Prüfungen).',
	)

	// the one with faults opens with its check: two errors and a warning, the three that were put in
	await page.reload()
	await page.locator('.drop-samples').getByRole('button', { name: 'Rechnung mit Fehlern' }).click()
	await expect(page.locator('.file-name')).toHaveText('beispiel-mit-fehlern.xml')
	await expect(page.getByRole('tab', { name: 'Prüfung' })).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('.check-rules')).toContainText('2 Fehler, 1 Warnung', { timeout: 30_000 })
	await expect(page.locator('.finding-id')).toHaveText(['BR-CO-16', 'BR-DE-15', 'BR-CL-23'])

	// the English page offers the same under English names
	await page.goto('./en/')
	await expect(page.locator('.drop-samples').getByRole('button')).toHaveText(['XRechnung', 'ZUGFeRD (PDF)', 'Invoice with errors'])
	await page.locator('.drop-samples').getByRole('button', { name: 'Invoice with errors' }).click()
	await expect(page.locator('.file-name')).toHaveText('sample-with-errors.xml')
	await expect(page.locator('.check-rules')).toContainText('2 errors, 1 warning', { timeout: 30_000 })
	expect(problems).toEqual([])
})

test('the document can be printed with a button', async ({ page }) => {
	await page.addInitScript(() => {
		const counter = window as unknown as { printed: number }
		counter.printed = 0
		window.print = () => {
			counter.printed++
		}
	})
	await page.goto('./')
	await page.locator('.drop-samples').getByRole('button', { name: 'XRechnung' }).click()
	await expect(page.locator('.doc-number')).toContainText('R-2026-0815')
	await page.getByRole('button', { name: 'Drucken' }).click()
	expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1)

	// on paper: the document, and nothing of the page around it
	await page.emulateMedia({ media: 'print' })
	await expect(page.locator('.doc')).toBeVisible()
	for (const selector of ['.drop', '.tabs', '.toolbar', '.intro', '.about', '.site-header nav']) {
		await expect(page.locator(selector).first()).toBeHidden()
	}
	// the button belongs to the document: the other views have none
	await page.emulateMedia({ media: 'screen' })
	await page.getByRole('tab', { name: 'XML' }).click()
	await expect(page.getByRole('button', { name: 'Drucken' })).toHaveCount(0)
})

test('the start page says what the viewer does, and says it to search engines in their form too', async ({ page, baseURL }) => {
	const problems = watchProblems(page)
	const site = (baseURL ?? '').replace(/\/+$/, '')
	for (const [address, title, headings] of [
		['./', 'XRechnung und ZUGFeRD öffnen, lesen und prüfen | einvoiceview', ['Was der Viewer zeigt', 'Welche Dateien er liest', 'Was die Prüfung umfasst', 'Häufige Fragen']],
		['./en/', 'Open, read and check XRechnung and ZUGFeRD | einvoiceview', ['What the viewer shows', 'Which files it reads', 'What the check covers', 'Frequent questions']],
	] as const) {
		await page.goto(address)
		expect(await page.title()).toBe(title)
		await expect(page.locator('.about h2')).toHaveText([...headings])

		// the structured data: the viewer as a web application, and the questions as they stand on the page
		const data = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((text) => JSON.parse(text))
		expect(data.map((item) => item['@type'])).toEqual(['WebApplication', 'FAQPage'])
		expect(data[0]).toMatchObject({ name: 'einvoiceview', url: `${site}/${address.slice(2)}`, offers: { price: '0' } })
		expect(data[0].description).toBe(await page.locator('meta[name="description"]').getAttribute('content'))
		const questions = await page.locator('.faq h3').allTextContents()
		const answers = await page.locator('.faq p').allTextContents()
		expect(questions).toHaveLength(5)
		expect(data[1].mainEntity.map((entry: { name: string }) => entry.name)).toEqual(questions)
		expect(data[1].mainEntity.map((entry: { acceptedAnswer: { text: string } }) => entry.acceptedAnswer.text)).toEqual(answers)
	}
	// the pages of plain text carry none
	await page.goto('./impressum/')
	await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0)
	expect(problems).toEqual([])
})

test('a file that is neither PDF nor XML is refused with a message', async ({ page }) => {
	await page.goto('./')
	await page
		.locator('input[type=file]')
		.setInputFiles({ name: 'notiz.txt', mimeType: 'text/plain', buffer: Buffer.from('Nur Text') })
	await expect(page.getByRole('alert')).toContainText('weder ein PDF noch eine XML-Datei')
})

test('the English page speaks English', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./en/')
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open, read and check e-invoices')
	await page.locator('input[type=file]').setInputFiles(xmlFile('order.xml', ublOrder()))
	await expect(page.locator('.summary-kind')).toHaveText('Order')
	await page.getByRole('link', { name: 'Deutsch' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('E-Rechnung öffnen, lesen und prüfen')
	expect(problems).toEqual([])
})

test('legal notice and privacy notice are reachable from every page, in both languages', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	await page.getByRole('link', { name: 'Impressum' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Impressum')
	const notice = page.locator('main')
	await expect(notice).toContainText('Milano Engineering GmbH')
	await expect(notice).toContainText('Steffen Braune und Alexander Gräf')
	await expect(notice).toContainText('Amtsgericht Frankfurt am Main')
	await expect(notice).toContainText('HRB 51904')
	await expect(notice).toContainText('DE216986030')
	await expect(notice.getByRole('link', { name: 'info@milanoengineering.com' })).toHaveAttribute('href', 'mailto:info@milanoengineering.com')

	await page.getByRole('link', { name: 'Datenschutz' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Datenschutzerklärung')
	await expect(page.locator('main')).toContainText('GitHub Pages')

	// the English counterpart, and from there back to the viewer
	await page.getByRole('link', { name: 'English' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy notice')
	await page.getByRole('link', { name: 'Legal notice' }).click()
	await expect(page.locator('main')).toContainText('the managing directors Steffen Braune and Alexander Gräf')
	await page.getByRole('link', { name: 'einvoiceview' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open, read and check e-invoices')
	expect(problems).toEqual([])
})

test('the sources of test data are listed in both languages and reachable from the start page', async ({ page }) => {
	const problems = watchProblems(page)
	await page.goto('./')
	await page.locator('.intro').getByRole('link', { name: 'Testdaten' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Testdaten')
	await expect(page.getByRole('heading', { level: 2 })).toHaveText(['XRechnung', 'ZUGFeRD und Factur-X', 'EN 16931', 'Peppol', 'Order-X'])

	// every source is a link to its publisher, and each of the eight has its own
	const sources = page.locator('main h3 a')
	await expect(sources).toHaveCount(8)
	const addresses = await sources.evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href))
	expect(addresses).toEqual([
		'https://github.com/itplr-kosit/xrechnung-testsuite',
		'https://www.ferd-net.de/faqs/zugferd-beispielrechnungen',
		'https://github.com/ZUGFeRD/corpus',
		'https://fnfe-mpe.org/factur-x/',
		'https://github.com/ConnectingEurope/eInvoicing-EN16931',
		'https://github.com/OpenPEPPOL/peppol-bis-invoice-3',
		'https://docs.peppol.eu/poacc/upgrade-3/',
		'https://www.ferd-net.de/download-order-x',
	])
	// a link to another site says nothing about where the visitor comes from
	for (const link of await page.locator('main a[href^="http"]').all()) await expect(link).toHaveAttribute('rel', 'noopener')
	await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer')

	// the English counterpart names the same sources, and leads back to the viewer
	await page.getByRole('link', { name: 'English' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test data')
	expect(await page.locator('main h3 a').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href))).toEqual(addresses)
	await page.locator('main').getByRole('link', { name: 'viewer' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open, read and check e-invoices')

	// the footer of every page leads there
	for (const [address, name] of [['./impressum/', 'Testdaten'], ['./en/privacy/', 'Test data'], ['./en/', 'Test data']] as const) {
		await page.goto(address)
		await page.locator('.site-footer').getByRole('link', { name }).click()
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
	}
	expect(problems).toEqual([])
})

test('a search engine learns the address of every page, its counterpart in the other language and where the sitemap is', async ({ page, request, baseURL }) => {
	const site = (baseURL ?? '').replace(/\/+$/, '')
	const pairs = [
		['', 'en/'],
		['testdaten/', 'en/test-data/'],
		['impressum/', 'en/legal-notice/'],
		['datenschutz/', 'en/privacy/'],
	] as const
	for (const [de, en] of pairs) {
		for (const path of [de, en]) {
			await page.goto(`./${path}`)
			const href = (selector: string) => page.locator(selector).getAttribute('href')
			const content = (selector: string) => page.locator(selector).getAttribute('content')
			expect(await href('link[rel="canonical"]')).toBe(`${site}/${path}`)
			expect(await href('link[rel="alternate"][hreflang="de"]')).toBe(`${site}/${de}`)
			expect(await href('link[rel="alternate"][hreflang="en"]')).toBe(`${site}/${en}`)
			expect(await href('link[rel="alternate"][hreflang="x-default"]')).toBe(`${site}/${de}`)
			await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
			// what a preview of a link to the page shows: its own title, and an image that exists
			expect(await content('meta[property="og:title"]')).toBe(await page.title())
			expect(await content('meta[property="og:url"]')).toBe(`${site}/${path}`)
			expect(await content('meta[property="og:locale"]')).toBe(path === de ? 'de_DE' : 'en_GB')
			expect((await request.get((await content('meta[property="og:image"]'))!)).status()).toBe(200)
		}
	}
	// the start page describes itself, and the preview says the same
	await page.goto('./')
	const description = await page.locator('meta[name="description"]').getAttribute('content')
	expect(description).toContain('XRechnung')
	expect(await page.locator('meta[property="og:description"]').getAttribute('content')).toBe(description)

	// the sitemap lists every page once, and every address in it is there
	const sitemap = await (await request.get('./sitemap.xml')).text()
	const listed = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]!)
	expect([...listed].sort()).toEqual(pairs.flat().map((path) => `${site}/${path}`).sort())
	for (const address of listed) expect((await request.get(address)).status(), address).toBe(200)
	expect(sitemap.match(/hreflang="x-default"/g)).toHaveLength(8)

	const robots = await (await request.get('./robots.txt')).text()
	expect(robots).toContain(`Sitemap: ${site}/sitemap.xml`)
	expect(robots).not.toContain('Disallow')
})

test('every page carries the logo and the icons', async ({ page, request }) => {
	const problems = watchProblems(page)
	for (const address of ['./', './en/', './impressum/', './en/privacy/', './testdaten/', './en/test-data/']) {
		await page.goto(address)
		// one logo is shown, the one for a light background, and it has loaded
		const logo = page.locator('.brand img:visible')
		await expect(logo).toHaveCount(1)
		await expect(logo).toHaveAttribute('alt', 'einvoiceview')
		await expect(logo).toHaveAttribute('src', /logo-light\.svg$/)
		expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
		// every icon the page names is there, however deep the page lies
		const links = await page
			.locator('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')
			.evaluateAll((elements) => elements.map((element) => (element as HTMLLinkElement).href))
		expect(links).toHaveLength(4)
		for (const link of links) expect((await request.get(link)).status(), link).toBe(200)
	}

	// on a dark background the other logo
	await page.emulateMedia({ colorScheme: 'dark' })
	await expect(page.locator('.brand img:visible')).toHaveAttribute('src', /logo-dark\.svg$/)

	// the manifest names icons that exist, and the policy lets the browser read it
	const address = await page.locator('link[rel="manifest"]').evaluate((element) => (element as HTMLLinkElement).href)
	const manifest = (await (await request.get(address)).json()) as { name: string; icons: { src: string }[] }
	expect(manifest.name).toBe('einvoiceview')
	expect(manifest.icons).toHaveLength(2)
	for (const icon of manifest.icons) expect((await request.get(new URL(icon.src, address).href)).status(), icon.src).toBe(200)
	expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain("manifest-src 'self'")
	expect(problems).toEqual([])
})

test('the page cannot open connections, and the service worker adds the policy as a header', async ({ page }) => {
	await page.goto('./')

	// the policy in the page's <meta> tag: no request of the page's own making gets out
	const outcome = await page.evaluate(async () => {
		const attempt = (url: string) => fetch(url).then(() => 'sent', () => 'refused')
		return { elsewhere: await attempt('https://example.com/'), here: await attempt(location.href) }
	})
	expect(outcome).toEqual({ elsewhere: 'refused', here: 'refused' })

	// once the worker is in charge, every page arrives with the policy as a real header
	await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
	const response = await page.reload()
	const policy = response?.headers()['content-security-policy'] ?? ''
	expect(policy).toContain("default-src 'none'")
	expect(policy).toContain("frame-ancestors 'none'")
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('E-Rechnung öffnen, lesen und prüfen')
})
