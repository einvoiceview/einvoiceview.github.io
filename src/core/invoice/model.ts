// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// An invoice as EN 16931 describes it, independent of the XML syntax it arrived in. The CII and
// the UBL reader both fill this model, so that the same invoice looks the same in the viewer
// whether it came as ZUGFeRD or as XRechnung in UBL.
//
// The comments name the business terms (BT) and groups (BG) of EN 16931. Values are kept as
// written in the file; formatting for a reader happens in the view. Dates are the exception:
// they are brought to the form YYYY-MM-DD.

export interface Amount {
	value: string
	currency: string | null
}

export interface Quantity {
	value: string
	/** Unit code of UN/ECE Recommendation 20 or 21. */
	unit: string | null
}

export interface Identifier {
	value: string
	scheme: string | null
}

export interface Period {
	start: string | null
	end: string | null
}

export interface Address {
	lines: string[]
	city: string | null
	postCode: string | null
	subdivision: string | null
	/** ISO 3166-1 code. */
	country: string | null
}

export interface Contact {
	name: string | null
	phone: string | null
	email: string | null
}

export interface Party {
	name: string | null
	tradingName: string | null
	identifiers: Identifier[]
	legalRegistration: Identifier | null
	vatId: string | null
	taxRegistration: string | null
	legalInfo: string | null
	electronicAddress: Identifier | null
	address: Address | null
	contact: Contact | null
}

/** BG-1 */
export interface Note {
	subject: string | null
	text: string
}

/** BG-3 */
export interface PrecedingInvoice {
	number: string
	date: string | null
}

/** BG-20, BG-21 on the document; BG-27, BG-28 on a line. */
export interface AllowanceCharge {
	charge: boolean
	amount: Amount | null
	baseAmount: Amount | null
	percentage: string | null
	reason: string | null
	reasonCode: string | null
	vatCategory: string | null
	vatRate: string | null
}

/** BG-23 */
export interface VatBreakdown {
	taxableAmount: Amount | null
	taxAmount: Amount | null
	category: string | null
	rate: string | null
	exemptionReason: string | null
	exemptionReasonCode: string | null
}

/** BG-24 */
export interface Attachment {
	reference: string | null
	description: string | null
	uri: string | null
	fileName: string | null
	mimeType: string | null
	/** The attached file as base64, as it stands in the XML. */
	content: string | null
}

/** BG-17 */
export interface CreditTransfer {
	account: string | null
	accountName: string | null
	bic: string | null
}

/** BG-16 with BG-17 to BG-19, the due date and the payment terms. */
export interface Payment {
	meansCode: string | null
	meansText: string | null
	remittance: string | null
	creditTransfers: CreditTransfer[]
	cardNumber: string | null
	cardHolder: string | null
	mandate: string | null
	creditorId: string | null
	debitedAccount: string | null
	terms: string | null
	dueDate: string | null
}

/** BG-13 with BG-15 */
export interface Delivery {
	name: string | null
	locationId: Identifier | null
	date: string | null
	address: Address | null
}

/** BG-22 */
export interface Totals {
	lineNet: Amount | null
	allowances: Amount | null
	charges: Amount | null
	net: Amount | null
	vat: Amount | null
	vatInTaxCurrency: Amount | null
	gross: Amount | null
	paid: Amount | null
	rounding: Amount | null
	due: Amount | null
}

/** BG-32 */
export interface ItemAttribute {
	name: string
	value: string
}

/** What a line of an invoice and a line of an order have in common: the item, its price, the amount. */
export interface LineItem {
	id: string | null
	note: string | null
	quantity: Quantity | null
	netAmount: Amount | null
	accountingReference: string | null
	allowancesCharges: AllowanceCharge[]
	netPrice: Amount | null
	priceDiscount: Amount | null
	grossPrice: Amount | null
	priceBaseQuantity: Quantity | null
	vatCategory: string | null
	vatRate: string | null
	name: string | null
	description: string | null
	sellerItemId: string | null
	buyerItemId: string | null
	standardItemId: Identifier | null
	classifications: Identifier[]
	originCountry: string | null
	attributes: ItemAttribute[]
}

/** What is known about the item of a line, apart from quantity, price and amount. */
export type ItemInfo = Pick<
	LineItem,
	| 'name'
	| 'description'
	| 'sellerItemId'
	| 'buyerItemId'
	| 'standardItemId'
	| 'classifications'
	| 'originCountry'
	| 'attributes'
	| 'vatCategory'
	| 'vatRate'
>

/** BG-25 */
export interface InvoiceLine extends LineItem {
	objectId: Identifier | null
	orderLineReference: string | null
	period: Period | null
}

export interface Invoice {
	number: string | null
	issueDate: string | null
	typeCode: string | null
	currency: string | null
	taxCurrency: string | null
	taxPointDate: string | null
	taxPointDateCode: string | null
	buyerReference: string | null
	projectReference: string | null
	contractReference: string | null
	purchaseOrderReference: string | null
	salesOrderReference: string | null
	receivingAdviceReference: string | null
	despatchAdviceReference: string | null
	tenderReference: string | null
	objectReference: Identifier | null
	buyerAccountingReference: string | null
	notes: Note[]
	precedingInvoices: PrecedingInvoice[]
	seller: Party | null
	buyer: Party | null
	payee: Party | null
	taxRepresentative: Party | null
	delivery: Delivery | null
	period: Period | null
	payment: Payment
	allowancesCharges: AllowanceCharge[]
	totals: Totals
	vatBreakdown: VatBreakdown[]
	attachments: Attachment[]
	lines: InvoiceLine[]
}
