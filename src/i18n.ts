// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The texts of the viewer in German and English. Each language has its own page (/ and /en/),
// and the page's lang attribute says which texts to use.

import type { Detection, DocumentKind, Syntax } from './core/detect.ts'
import type { RemarkKind } from './core/invoice/plausibility.ts'
import type { DifferenceKind, Scope } from './core/invoice/recalculate.ts'
import type { LoadedEntry } from './core/load.ts'
import type { Severity } from './core/validation/schematron.ts'
import type { SampleId } from './samples/index.ts'

export type Locale = 'de' | 'en'

export interface Messages {
	dropTitle: string
	dropChoose: string
	dropAgain: string
	dropPrivacy: string
	sampleLead: string
	samples: Record<SampleId, { label: string; fileName: string }>
	print: string
	checkDisclaimer: string
	checkRulesTitle: string
	/** Said where the viewer has no schema and no rule files for a document. `profile` is what the document says it is. */
	checkNoRules(profile: string): string
	recalcTitle: string
	recalcLead: Record<Scope, string>
	recalcNothing: string
	recalcClean(checked: number): string
	recalcDifferences(count: number, checked: number): string
	/** What an amount is, and what it is calculated from. `where` is the line or the VAT rate, already formatted. */
	recalcKinds: Record<DifferenceKind, { label(where: string): string; from: string }>
	recalcStated: string
	recalcCalculated: string
	recalcDifference: string
	recalcLineByLine: string
	plausTitle: string
	plausLead: string
	plausClean(checked: number): string
	plausRemarks(count: number, checked: number): string
	/**
	 * A remark in words. `value` and `other` are the two values it is about, already formatted; `whose`
	 * names the party, the account or the line.
	 */
	plausKinds: Record<RemarkKind, { label(whose: string): string; text(value: string, other: string): string }>
	plausRoles: Record<'seller' | 'buyer' | 'taxRepresentative' | 'paymentAccount' | 'debitedAccount', string>
	plausLine(line: string): string
	plausInvoicePeriod: string
	northernIreland: string
	loading: string
	framed: string
	errorUnsupported: string
	errorPdfPassword: string
	errorPdfInvalid: string
	errorUnexpected: string
	pdfNoAttachments: string
	embeddedFiles: string
	download: string
	otherFile: string
	malformedXml: string
	notXml: string
	xmlMalformed: string
	viewDocument: string
	viewOutline: string
	viewSource: string
	viewCheck: string
	/** The name of the check's tab once the number of errors and warnings is known, and while it is not. */
	viewCheckCount(count: number): string
	viewCheckRunning: string
	/** What the number beside the tab's name says, in words. */
	viewCheckCountTitle(count: number): string
	checkRunning: string
	checkFailed: string
	checkClean: string
	checkCounts(errors: number, warnings: number, notes: number): string
	checkAgainst: string
	checkRuleSet(title: string, version: string, checks: number): string
	checkSchema(title: string): string
	checkSchemaBroken: string
	checkLine(line: number): string
	checkMorePlaces(count: number): string
	checkUnevaluated: string
	checkLevels(product: string, release: string, scenario: string): string
	checkPublishedAs(severity: string): string
	checkRuleLink(publisher: string, forUbl: boolean): string
	checkRuleSetLink: string
	checkLinksNote(publisher: string, forUbl: boolean): string
	severity: Record<Severity, string>
	expandAll: string
	collapseAll: string
	sourceShortened(shown: number, total: number): string
	charactersOmitted(count: number): string
	fieldKind: string
	fieldSyntax: string
	fieldProfile: string
	fieldSpecification: string
	fieldProcess: string
	fieldTypeCode: string
	fieldRoot: string
	kind: Record<DocumentKind, string>
	syntax: Record<Syntax, string>
	otherUbl(type: string): string
	unitBytes: string
}

const de: Messages = {
	dropTitle: 'PDF oder XML hier ablegen',
	dropChoose: 'Datei auswählen',
	dropAgain: 'Andere Datei öffnen',
	dropPrivacy: 'Die Datei wird in Ihrem Browser verarbeitet und nicht hochgeladen.',
	sampleLead: 'Oder ein Beispiel laden:',
	samples: {
		xrechnung: { label: 'XRechnung', fileName: 'beispiel-xrechnung.xml' },
		zugferd: { label: 'ZUGFeRD (PDF)', fileName: 'beispiel-zugferd.pdf' },
		faulty: { label: 'Rechnung mit Fehlern', fileName: 'beispiel-mit-fehlern.xml' },
	},
	print: 'Drucken',
	checkDisclaimer: 'Das Ergebnis ist eine Hilfe ohne Gewähr und ersetzt keine steuerliche oder rechtliche Beratung.',
	checkRulesTitle: 'Schema und Regeln',
	checkNoRules: (profile) =>
		'Gegen XML-Schema und veröffentlichte Regeln ist dieses Dokument nicht geprüft. Der Viewer hat die Regeln von EN 16931, XRechnung 3.0, ZUGFeRD, Factur-X, Order-X und Peppol BIS 3, aber keine für „' +
		profile +
		'“. Geprüft ist, was oben steht.',
	recalcTitle: 'Nachrechnung',
	recalcLead: {
		full: 'Der Viewer rechnet die Beträge selbst nach, unabhängig von den Regeln und auf den Cent: jede Position aus Menge und Preis, die Summen, die Umsatzsteuer je Satz und die Gesamtbeträge.',
		partial:
			'Der Viewer rechnet nach, was sich bei diesem Dokument für sich prüfen lässt, unabhängig von den Regeln und auf den Cent: jede Position aus Menge und Preis, die Umsatzsteuer je Satz, die Steuersumme und den Bruttobetrag. Die übrigen Summen können Bestandteile haben, die der Viewer nicht liest.',
	},
	recalcNothing: 'Das Dokument enthält zu wenig Angaben, um Beträge nachzurechnen.',
	recalcClean: (checked) => (checked === 1 ? 'Der nachgerechnete Betrag stimmt.' : 'Alle ' + checked + ' nachgerechneten Beträge stimmen.'),
	recalcDifferences: (count, checked) =>
		count + ' von ' + checked + (checked === 1 ? ' nachgerechneten Betrag' : ' nachgerechneten Beträgen') + (count === 1 ? ' weicht ab.' : ' weichen ab.'),
	recalcKinds: {
		lineNet: { label: (line) => 'Position ' + line + ': Nettobetrag', from: 'Menge × Preis je Einheit, zuzüglich Zuschläge, abzüglich Nachlässe der Position' },
		lineSum: { label: () => 'Summe der Positionen', from: 'Nettobeträge aller Positionen' },
		allowanceSum: { label: () => 'Summe der Nachlässe', from: 'Nachlässe auf Dokumentebene' },
		chargeSum: { label: () => 'Summe der Zuschläge', from: 'Zuschläge auf Dokumentebene' },
		netTotal: { label: () => 'Nettobetrag', from: 'Summe der Positionen − Nachlässe + Zuschläge' },
		taxableAmount: { label: (rate) => 'Bemessungsgrundlage ' + rate, from: 'Positionen dieses Steuersatzes − Nachlässe + Zuschläge' },
		vatAmount: { label: (rate) => 'Umsatzsteuer ' + rate, from: 'Bemessungsgrundlage × Steuersatz, einmal gerundet' },
		vatTotal: { label: () => 'Umsatzsteuer gesamt', from: 'Umsatzsteuer aller Sätze' },
		gross: { label: () => 'Bruttobetrag', from: 'Nettobetrag + Umsatzsteuer' },
		due: { label: () => 'Zahlbetrag', from: 'Bruttobetrag − bereits gezahlt + Rundung' },
	},
	recalcStated: 'angegeben',
	recalcCalculated: 'nachgerechnet',
	recalcDifference: 'Abweichung',
	recalcLineByLine: 'Der angegebene Betrag ergibt sich, wenn die Steuer je Position gerundet und dann addiert wird.',
	plausTitle: 'Kennungen und Daten',
	plausLead:
		'Der Viewer sieht sich außerdem an, was sich an einer Angabe für sich prüfen lässt: die Prüfziffern von IBAN und Leitweg-ID, die Form der Umsatzsteuer-Identifikationsnummern und ob Daten einander widersprechen. Ob es das Konto, die Behörde oder den Steuerpflichtigen gibt, prüft er nicht.',
	plausClean: (checked) => (checked === 1 ? 'Die geprüfte Angabe ist unauffällig.' : 'Alle ' + checked + ' geprüften Angaben sind unauffällig.'),
	plausRemarks: (count, checked) => count + ' von ' + checked + (checked === 1 ? ' geprüften Angabe' : ' geprüften Angaben') + (count === 1 ? ' fällt auf.' : ' fallen auf.'),
	plausKinds: {
		ibanChecksum: { label: (whose) => 'IBAN: ' + whose, text: (value) => value + ': Die Prüfziffern passen nicht zum Rest der Nummer.' },
		leitwegIdChecksum: { label: () => 'Leitweg-ID in der Käuferreferenz', text: (value) => value + ': Die Prüfziffern passen nicht zum Rest der Kennung.' },
		vatIdForm: {
			label: (whose) => 'Umsatzsteuer-Identifikationsnummer: ' + whose,
			text: (value, country) => value + ': hat nicht die Form, die ' + country + ' seinen Nummern gibt.',
		},
		dueBeforeIssue: { label: () => 'Fälligkeit', text: (due, issue) => 'Fällig am ' + due + ', ausgestellt am ' + issue + ': Die Fälligkeit liegt vor dem Rechnungsdatum.' },
		issueInFuture: { label: () => 'Rechnungsdatum', text: (issue) => issue + ' liegt in der Zukunft.' },
		periodReversed: { label: (whose) => whose, text: (end, start) => 'Beginnt am ' + start + ', endet am ' + end + ': Das Ende liegt vor dem Beginn.' },
	},
	plausRoles: {
		seller: 'Verkäufer',
		buyer: 'Käufer',
		taxRepresentative: 'Steuervertreter',
		paymentAccount: 'Zahlungskonto',
		debitedAccount: 'belastetes Konto',
	},
	plausLine: (line) => 'Position ' + line + ': Zeitraum',
	plausInvoicePeriod: 'Abrechnungszeitraum',
	northernIreland: 'Nordirland',
	loading: 'Die Datei wird gelesen.',
	framed: 'Der Viewer läuft nicht innerhalb einer anderen Seite.',
	errorUnsupported: 'Diese Datei ist weder ein PDF noch eine XML-Datei.',
	errorPdfPassword: 'Dieses PDF ist mit einem Kennwort geschützt und kann nicht gelesen werden.',
	errorPdfInvalid: 'Dieses PDF ist beschädigt und kann nicht gelesen werden.',
	errorUnexpected: 'Die Datei konnte nicht gelesen werden.',
	pdfNoAttachments: 'Dieses PDF enthält keine eingebetteten Dateien, also auch keine maschinenlesbaren Rechnungsdaten.',
	embeddedFiles: 'Eingebettete Dateien',
	download: 'Herunterladen',
	otherFile: 'Keine XML-Datei',
	malformedXml: 'Fehlerhaftes XML',
	notXml: 'Diese Datei ist keine XML-Datei. Sie können sie herunterladen.',
	xmlMalformed: 'Diese XML-Datei ist fehlerhaft und lässt sich nicht als Dokument lesen.',
	viewDocument: 'Beleg',
	viewOutline: 'Gliederung',
	viewSource: 'XML',
	viewCheck: 'Prüfung',
	viewCheckCount: (count) => 'Prüfung (' + count + ')',
	viewCheckRunning: 'Prüfung (…)',
	viewCheckCountTitle: (count) =>
		count === 0 ? 'Keine Fehler und keine Warnungen' : count === 1 ? '1 Fehler oder Warnung' : count + ' Fehler und Warnungen',
	checkRunning: 'Die Regeln werden geprüft. Das dauert einen Moment.',
	checkFailed: 'Die Prüfung konnte nicht ausgeführt werden.',
	checkClean: 'Kein Verstoß gegen die geprüften Regeln gefunden.',
	checkCounts: (errors, warnings, notes) =>
		[
			errors > 0 ? errors + ' Fehler' : '',
			warnings > 0 ? warnings + (warnings === 1 ? ' Warnung' : ' Warnungen') : '',
			notes > 0 ? notes + (notes === 1 ? ' Hinweis' : ' Hinweise') : '',
		]
			.filter(Boolean)
			.join(', '),
	checkAgainst: 'Geprüft gegen',
	checkRuleSet: (title, version, checks) => title + ', Regeln ' + version + ' (' + checks + ' Prüfungen)',
	checkSchema: (title) => 'XML-Schema ' + title,
	checkSchemaBroken:
		'Das Dokument entspricht nicht dem XML-Schema. Die Regeln setzen ein Dokument voraus, das dem Schema entspricht. Was sie hier melden, kann eine Folge davon sein.',
	checkLine: (line) => 'Zeile ' + line,
	checkMorePlaces: (count) => 'und ' + count + (count === 1 ? ' weitere Stelle' : ' weitere Stellen'),
	checkUnevaluated:
		'Diese Regeln ließen sich nicht auswerten. Das geschieht meist, wenn das Dokument nicht dem XML-Schema entspricht.',
	checkLevels: (product, release, scenario) =>
		'Fehler, Warnungen und Hinweise sind so eingestuft wie im Validator der KoSIT: Konfiguration ' +
		product +
		' vom ' +
		release.split('-').reverse().join('.') +
		', Szenario „' +
		scenario +
		'“.',
	checkPublishedAs: (severity) => 'laut Regeldatei: ' + severity,
	checkRuleLink: (publisher, forUbl) => 'Beschreibung dieser Regel bei ' + publisher + (forUbl ? ' (dort mit den Stellen in UBL)' : ''),
	checkRuleSetLink: 'Unterlagen des Herausgebers zu diesen Regeln',
	checkLinksNote: (publisher, forUbl) =>
		'Die Nummer einer Regel führt zu ihrer Beschreibung bei ' +
		publisher +
		' (docs.peppol.eu), wo es dort eine Seite für sie gibt.' +
		(forUbl ? ' Die Seiten dort beschreiben die Regeln für UBL: Die Regel ist dieselbe, die genannten Stellen sind die von UBL.' : ''),
	severity: { fatal: 'Fehler', warning: 'Warnung', information: 'Hinweis' },
	expandAll: 'Alles aufklappen',
	collapseAll: 'Alles zuklappen',
	sourceShortened: (shown, total) => `Die Anzeige endet nach ${shown} von ${total} Zeilen.`,
	charactersOmitted: (count) => `${count} weitere Zeichen`,
	fieldKind: 'Dokumentart',
	fieldSyntax: 'Format',
	fieldProfile: 'Profil',
	fieldSpecification: 'Spezifikation',
	fieldProcess: 'Geschäftsprozess',
	fieldTypeCode: 'Belegartcode',
	fieldRoot: 'Wurzelelement',
	kind: {
		invoice: 'Rechnung',
		creditNote: 'Gutschrift',
		order: 'Bestellung',
		orderChange: 'Bestelländerung',
		orderResponse: 'Bestellantwort',
		orderAgreement: 'Bestellvereinbarung',
		orderCancellation: 'Bestellstornierung',
		despatchAdvice: 'Lieferavis',
		receiptAdvice: 'Wareneingangsmeldung',
		catalogue: 'Katalog',
		applicationResponse: 'Rückmeldung',
		otherUbl: 'UBL-Dokument',
		unknown: 'Unbekanntes XML-Dokument',
	},
	syntax: {
		cii: 'UN/CEFACT Cross Industry Invoice (CII)',
		cio: 'UN/CEFACT Cross Industry Order (Order-X)',
		zugferd1: 'ZUGFeRD 1.0',
		ubl: 'UBL 2',
		unknown: 'XML',
	},
	otherUbl: (type) => `UBL-Dokument „${type}“`,
	unitBytes: 'Bytes',
}

const en: Messages = {
	dropTitle: 'Drop a PDF or XML file here',
	dropChoose: 'Choose a file',
	dropAgain: 'Open another file',
	dropPrivacy: 'The file is processed in your browser and is not uploaded.',
	sampleLead: 'Or load a sample:',
	samples: {
		xrechnung: { label: 'XRechnung', fileName: 'sample-xrechnung.xml' },
		zugferd: { label: 'ZUGFeRD (PDF)', fileName: 'sample-zugferd.pdf' },
		faulty: { label: 'Invoice with errors', fileName: 'sample-with-errors.xml' },
	},
	print: 'Print',
	checkDisclaimer: 'The result is an aid without warranty and replaces no tax or legal advice.',
	checkRulesTitle: 'Schema and rules',
	checkNoRules: (profile) =>
		'This document is not checked against an XML schema or published rules. The viewer has the rules of EN 16931, XRechnung 3.0, ZUGFeRD, Factur-X, Order-X and Peppol BIS 3, and none for "' +
		profile +
		'". What is checked stands above.',
	recalcTitle: 'Recalculation',
	recalcLead: {
		full: 'The viewer recalculates the amounts itself, apart from the rules and to the cent: every line from quantity and price, the sums, the VAT of each rate and the totals.',
		partial:
			'The viewer recalculates what can be checked on its own in this document, apart from the rules and to the cent: every line from quantity and price, the VAT of each rate, the VAT total and the total with VAT. The other sums can have parts the viewer does not read.',
	},
	recalcNothing: 'The document gives too little to recalculate any amount.',
	recalcClean: (checked) => (checked === 1 ? 'The recalculated amount is right.' : 'All ' + checked + ' recalculated amounts are right.'),
	recalcDifferences: (count, checked) =>
		count + ' of ' + checked + (checked === 1 ? ' recalculated amount' : ' recalculated amounts') + (count === 1 ? ' differs.' : ' differ.'),
	recalcKinds: {
		lineNet: { label: (line) => 'Line ' + line + ': net amount', from: 'quantity × price per unit, plus charges, minus allowances of the line' },
		lineSum: { label: () => 'Sum of the lines', from: 'net amounts of all lines' },
		allowanceSum: { label: () => 'Sum of allowances', from: 'allowances on document level' },
		chargeSum: { label: () => 'Sum of charges', from: 'charges on document level' },
		netTotal: { label: () => 'Total without VAT', from: 'sum of the lines − allowances + charges' },
		taxableAmount: { label: (rate) => 'Taxable amount ' + rate, from: 'lines of this rate − allowances + charges' },
		vatAmount: { label: (rate) => 'VAT ' + rate, from: 'taxable amount × rate, rounded once' },
		vatTotal: { label: () => 'VAT total', from: 'VAT of all rates' },
		gross: { label: () => 'Total with VAT', from: 'total without VAT + VAT' },
		due: { label: () => 'Amount due', from: 'total with VAT − paid + rounding' },
	},
	recalcStated: 'stated',
	recalcCalculated: 'recalculated',
	recalcDifference: 'difference',
	recalcLineByLine: 'The stated amount is what rounding the VAT of each line and adding it up gives.',
	plausTitle: 'Identifiers and dates',
	plausLead:
		'The viewer also looks at what can be checked about a single detail on its own: the check digits of IBAN and Leitweg-ID, the form of VAT identification numbers, and whether dates contradict each other. It does not check whether the account, the authority or the taxpayer exists.',
	plausClean: (checked) => (checked === 1 ? 'The detail that was checked is in order.' : 'All ' + checked + ' details that were checked are in order.'),
	plausRemarks: (count, checked) => count + ' of ' + checked + (checked === 1 ? ' checked detail' : ' checked details') + (count === 1 ? ' stands out.' : ' stand out.'),
	plausKinds: {
		ibanChecksum: { label: (whose) => 'IBAN: ' + whose, text: (value) => value + ': the check digits do not fit the rest of the number.' },
		leitwegIdChecksum: { label: () => 'Leitweg-ID in the buyer reference', text: (value) => value + ': the check digits do not fit the rest of the identifier.' },
		vatIdForm: {
			label: (whose) => 'VAT identification number: ' + whose,
			text: (value, country) => value + ': does not have the form ' + country + ' gives its numbers.',
		},
		dueBeforeIssue: { label: () => 'Due date', text: (due, issue) => 'Due on ' + due + ', issued on ' + issue + ': the due date is before the invoice date.' },
		issueInFuture: { label: () => 'Invoice date', text: (issue) => issue + ' is in the future.' },
		periodReversed: { label: (whose) => whose, text: (end, start) => 'Starts on ' + start + ', ends on ' + end + ': the end is before the start.' },
	},
	plausRoles: {
		seller: 'seller',
		buyer: 'buyer',
		taxRepresentative: 'tax representative',
		paymentAccount: 'payment account',
		debitedAccount: 'debited account',
	},
	plausLine: (line) => 'Line ' + line + ': period',
	plausInvoicePeriod: 'Invoicing period',
	northernIreland: 'Northern Ireland',
	loading: 'Reading the file.',
	framed: 'The viewer does not run inside another page.',
	errorUnsupported: 'This file is neither a PDF nor an XML file.',
	errorPdfPassword: 'This PDF is protected by a password and cannot be read.',
	errorPdfInvalid: 'This PDF is damaged and cannot be read.',
	errorUnexpected: 'The file could not be read.',
	pdfNoAttachments: 'This PDF has no embedded files, so it holds no machine-readable invoice data.',
	embeddedFiles: 'Embedded files',
	download: 'Download',
	otherFile: 'Not an XML file',
	malformedXml: 'Malformed XML',
	notXml: 'This file is not an XML file. You can download it.',
	xmlMalformed: 'This XML file is malformed and cannot be read as a document.',
	viewDocument: 'Document',
	viewOutline: 'Outline',
	viewSource: 'XML',
	viewCheck: 'Check',
	viewCheckCount: (count) => 'Check (' + count + ')',
	viewCheckRunning: 'Check (…)',
	viewCheckCountTitle: (count) => (count === 0 ? 'No errors and no warnings' : count === 1 ? '1 error or warning' : count + ' errors and warnings'),
	checkRunning: 'Checking the rules. This takes a moment.',
	checkFailed: 'The check could not be run.',
	checkClean: 'No violation of the checked rules found.',
	checkCounts: (errors, warnings, notes) =>
		[
			errors > 0 ? errors + (errors === 1 ? ' error' : ' errors') : '',
			warnings > 0 ? warnings + (warnings === 1 ? ' warning' : ' warnings') : '',
			notes > 0 ? notes + (notes === 1 ? ' note' : ' notes') : '',
		]
			.filter(Boolean)
			.join(', '),
	checkAgainst: 'Checked against',
	checkRuleSet: (title, version, checks) => title + ', rules ' + version + ' (' + checks + ' checks)',
	checkSchema: (title) => 'XML schema ' + title,
	checkSchemaBroken:
		'The document is not valid against the XML schema. The rules assume a document that is. What they report here can be a consequence of that.',
	checkLine: (line) => 'line ' + line,
	checkMorePlaces: (count) => 'and ' + count + (count === 1 ? ' more place' : ' more places'),
	checkUnevaluated:
		'These rules could not be evaluated. That mostly happens when the document is not valid against the XML schema.',
	checkLevels: (product, release, scenario) =>
		'Errors, warnings and notes are graded as in the KoSIT validator: configuration ' +
		product +
		' of ' +
		release +
		', scenario "' +
		scenario +
		'".',
	checkPublishedAs: (severity) => 'in the rule file: ' + severity,
	checkRuleLink: (publisher, forUbl) => 'This rule as ' + publisher + ' describes it' + (forUbl ? ' (with the places in UBL)' : ''),
	checkRuleSetLink: "The publisher's documentation of these rules",
	checkLinksNote: (publisher, forUbl) =>
		'The number of a rule leads to its description by ' +
		publisher +
		' (docs.peppol.eu), where there is a page for it.' +
		(forUbl ? ' The pages there describe the rules for UBL: the rule is the same, the places named are those of UBL.' : ''),
	severity: { fatal: 'Error', warning: 'Warning', information: 'Note' },
	expandAll: 'Expand all',
	collapseAll: 'Collapse all',
	sourceShortened: (shown, total) => `The display ends after ${shown} of ${total} lines.`,
	charactersOmitted: (count) => `${count} more characters`,
	fieldKind: 'Document type',
	fieldSyntax: 'Format',
	fieldProfile: 'Profile',
	fieldSpecification: 'Specification',
	fieldProcess: 'Business process',
	fieldTypeCode: 'Document type code',
	fieldRoot: 'Root element',
	kind: {
		invoice: 'Invoice',
		creditNote: 'Credit note',
		order: 'Order',
		orderChange: 'Order change',
		orderResponse: 'Order response',
		orderAgreement: 'Order agreement',
		orderCancellation: 'Order cancellation',
		despatchAdvice: 'Despatch advice',
		receiptAdvice: 'Receipt advice',
		catalogue: 'Catalogue',
		applicationResponse: 'Application response',
		otherUbl: 'UBL document',
		unknown: 'Unrecognized XML document',
	},
	syntax: {
		cii: 'UN/CEFACT Cross Industry Invoice (CII)',
		cio: 'UN/CEFACT Cross Industry Order (Order-X)',
		zugferd1: 'ZUGFeRD 1.0',
		ubl: 'UBL 2',
		unknown: 'XML',
	},
	otherUbl: (type) => `UBL document "${type}"`,
	unitBytes: 'bytes',
}

export const locale: Locale = document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'de'

export const t: Messages = locale === 'en' ? en : de

const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })

export function formatSize(bytes: number): string {
	if (bytes < 1024) return `${number.format(bytes)} ${t.unitBytes}`
	if (bytes < 1024 * 1024) return `${number.format(bytes / 1024)} KB`
	return `${number.format(bytes / (1024 * 1024))} MB`
}

export function kindLabel(detection: Detection): string {
	return detection.kind === 'otherUbl' ? t.otherUbl(detection.rootName) : t.kind[detection.kind]
}

/** One line that says what an embedded file is. */
export function describeEntry(entry: LoadedEntry): string {
	if (!entry.xml) return t.otherFile
	if (!entry.detection) return t.malformedXml
	return [kindLabel(entry.detection), entry.detection.profile].filter(Boolean).join(', ')
}
