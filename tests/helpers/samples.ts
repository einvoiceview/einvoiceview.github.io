// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Synthetic documents for the tests. Parties, numbers and items are invented. They carry just
// enough structure to be recognized; they are not valid against any schema.

const RAM = 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100'
const CAC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2'
const CBC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2'

export function ciiInvoice(guideline: string, typeCode = '380'): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="${RAM}">
	<rsm:ExchangedDocumentContext>
		<ram:BusinessProcessSpecifiedDocumentContextParameter>
			<ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID>
		</ram:BusinessProcessSpecifiedDocumentContextParameter>
		<ram:GuidelineSpecifiedDocumentContextParameter>
			<ram:ID>${guideline}</ram:ID>
		</ram:GuidelineSpecifiedDocumentContextParameter>
	</rsm:ExchangedDocumentContext>
	<rsm:ExchangedDocument>
		<ram:ID>R-2026-0001</ram:ID>
		<ram:TypeCode>${typeCode}</ram:TypeCode>
	</rsm:ExchangedDocument>
	<rsm:SupplyChainTradeTransaction>
		<ram:ApplicableHeaderTradeAgreement>
			<ram:SellerTradeParty><ram:Name>Beispiel Lieferant GmbH</ram:Name></ram:SellerTradeParty>
			<ram:BuyerTradeParty><ram:Name>Muster Kunde AG</ram:Name></ram:BuyerTradeParty>
		</ram:ApplicableHeaderTradeAgreement>
	</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`
}

export function zugferd1Invoice(guideline = 'urn:ferd:CrossIndustryDocument:invoice:1p0:comfort'): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryDocument xmlns:rsm="urn:ferd:CrossIndustryDocument:invoice:1p0" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:12">
	<rsm:SpecifiedExchangedDocumentContext>
		<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${guideline}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
	</rsm:SpecifiedExchangedDocumentContext>
	<rsm:HeaderExchangedDocument>
		<ram:ID>R-2014-0001</ram:ID>
		<ram:TypeCode>380</ram:TypeCode>
	</rsm:HeaderExchangedDocument>
</rsm:CrossIndustryDocument>`
}

export function crossIndustryOrder(guideline = 'urn:order-x.eu:1p0:basic', typeCode = '220'): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:SCRDMCCBDACIOMessageStructure xmlns:rsm="urn:un:unece:uncefact:data:SCRDMCCBDACIOMessageStructure:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:128">
	<rsm:ExchangedDocumentContext>
		<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${guideline}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
	</rsm:ExchangedDocumentContext>
	<rsm:ExchangedDocument>
		<ram:ID>B-2026-0007</ram:ID>
		<ram:TypeCode>${typeCode}</ram:TypeCode>
	</rsm:ExchangedDocument>
</rsm:SCRDMCCBDACIOMessageStructure>`
}

export function ublInvoice(customization: string): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="${CAC}" xmlns:cbc="${CBC}">
	<cbc:CustomizationID>${customization}</cbc:CustomizationID>
	<cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
	<cbc:ID>R-2026-0002</cbc:ID>
	<cbc:IssueDate>2026-12-01</cbc:IssueDate>
	<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
	<cac:AccountingSupplierParty><cac:Party><cac:PartyName><cbc:Name>Beispiel Lieferant GmbH</cbc:Name></cac:PartyName></cac:Party></cac:AccountingSupplierParty>
</Invoice>`
}

export function ublCreditNote(customization: string): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2" xmlns:cac="${CAC}" xmlns:cbc="${CBC}">
	<cbc:CustomizationID>${customization}</cbc:CustomizationID>
	<cbc:ID>G-2026-0001</cbc:ID>
	<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>
</CreditNote>`
}

// The shape of the order a shop system embeds in its quotation PDFs: a Peppol BIS 3 order.
export function ublOrder(): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<Order xmlns="urn:oasis:names:specification:ubl:schema:xsd:Order-2" xmlns:cac="${CAC}" xmlns:cbc="${CBC}">
	<cbc:CustomizationID>urn:fdc:peppol.eu:poacc:trns:order:3</cbc:CustomizationID>
	<cbc:ProfileID>urn:fdc:peppol.eu:poacc:bis:ordering:3</cbc:ProfileID>
	<cbc:ID>A-2026-0042</cbc:ID>
	<cbc:IssueDate>2026-12-01</cbc:IssueDate>
	<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
	<cac:BuyerCustomerParty><cac:Party><cac:PartyName><cbc:Name>Muster Kunde AG</cbc:Name></cac:PartyName></cac:Party></cac:BuyerCustomerParty>
	<cac:SellerSupplierParty><cac:Party><cac:PartyName><cbc:Name>Beispiel Lieferant GmbH</cbc:Name></cac:PartyName></cac:Party></cac:SellerSupplierParty>
	<cac:OrderLine>
		<cac:LineItem>
			<cbc:ID>1</cbc:ID>
			<cbc:Quantity unitCode="C62">3</cbc:Quantity>
			<cbc:LineExtensionAmount currencyID="EUR">150.00</cbc:LineExtensionAmount>
			<cac:Price><cbc:PriceAmount currencyID="EUR">50.00</cbc:PriceAmount></cac:Price>
			<cac:Item><cbc:Name>Beispielartikel</cbc:Name></cac:Item>
		</cac:LineItem>
	</cac:OrderLine>
</Order>`
}

export function ublDocument(type: string): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<${type} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${type}-2" xmlns:cbc="${CBC}">
	<cbc:ID>X-1</cbc:ID>
</${type}>`
}
