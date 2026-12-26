// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Invented orders for the tests. The UBL order has the shape of the order an ERP system embeds in
// its quotation PDFs: validity, both parties with contact, a discount on every line, VAT by
// category and the anticipated totals. The second one is the same kind of document as Order-X.

const PARTY_NAMESPACES =
	'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"'

function ublParty(name: string, street: string, postCode: string, city: string, vat: string, contact: string): string {
	return `<cac:Party>
			<cbc:EndpointID schemeID="9930">${vat}</cbc:EndpointID>
			<cac:PartyName><cbc:Name>${name}</cbc:Name></cac:PartyName>
			<cac:PostalAddress>
				<cbc:StreetName>${street}</cbc:StreetName>
				<cbc:CityName>${city}</cbc:CityName>
				<cbc:PostalZone>${postCode}</cbc:PostalZone>
				<cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>
			</cac:PostalAddress>
			<cac:PartyTaxScheme><cbc:CompanyID>${vat}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
			<cac:PartyLegalEntity><cbc:RegistrationName>${name}</cbc:RegistrationName><cbc:CompanyID>${vat}</cbc:CompanyID></cac:PartyLegalEntity>
			<cac:Contact><cbc:Name>${contact}</cbc:Name><cbc:Telephone>+49 30 1234567</cbc:Telephone><cbc:ElectronicMail>kontakt@firma.example</cbc:ElectronicMail></cac:Contact>
		</cac:Party>`
}

function ublOrderLine(id: string, unit: string, quantity: string, price: string, amount: string, name: string, description: string, itemId: string): string {
	return `<cac:OrderLine>
		<cac:LineItem>
			<cbc:ID>${id}</cbc:ID>
			<cbc:Quantity unitCode="${unit}">${quantity}</cbc:Quantity>
			<cbc:LineExtensionAmount currencyID="EUR">${amount}</cbc:LineExtensionAmount>
			<cac:AllowanceCharge>
				<cbc:ChargeIndicator>false</cbc:ChargeIndicator>
				<cbc:AllowanceChargeReasonCode>95</cbc:AllowanceChargeReasonCode>
				<cbc:Amount currencyID="EUR">15.00</cbc:Amount>
			</cac:AllowanceCharge>
			<cac:Price><cbc:PriceAmount currencyID="EUR">${price}</cbc:PriceAmount></cac:Price>
			<cac:Item>
				<cbc:Description>${description}</cbc:Description>
				<cbc:Name>${name}</cbc:Name>
				<cac:SellersItemIdentification><cbc:ID>${itemId}</cbc:ID></cac:SellersItemIdentification>
				<cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19.0</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
			</cac:Item>
		</cac:LineItem>
	</cac:OrderLine>`
}

export const fullUblOrder = `<?xml version="1.0" encoding="UTF-8"?>
<Order xmlns="urn:oasis:names:specification:ubl:schema:xsd:Order-2" ${PARTY_NAMESPACES}>
	<cbc:CustomizationID>urn:fdc:peppol.eu:poacc:trns:order:3</cbc:CustomizationID>
	<cbc:ProfileID>urn:fdc:peppol.eu:poacc:bis:ordering:3</cbc:ProfileID>
	<cbc:ID>A-2026-0042</cbc:ID>
	<cbc:IssueDate>2026-12-01</cbc:IssueDate>
	<cbc:OrderTypeCode>220</cbc:OrderTypeCode>
	<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
	<cac:ValidityPeriod><cbc:EndDate>2026-12-31</cbc:EndDate></cac:ValidityPeriod>
	<cac:BuyerCustomerParty>
		${ublParty('Muster Kunde AG', 'Kundenstraße 5', '54321', 'Kundenhausen', 'DE987654321', 'Max Muster')}
	</cac:BuyerCustomerParty>
	<cac:SellerSupplierParty>
		${ublParty('Beispiel Lieferant GmbH', 'Musterweg 1', '12345', 'Musterstadt', 'DE123456789', 'Erika Beispiel')}
	</cac:SellerSupplierParty>
	<cac:Delivery>
		<cac:DeliveryParty><cac:PartyName><cbc:Name>Muster Kunde AG, Lager Nord</cbc:Name></cac:PartyName></cac:DeliveryParty>
	</cac:Delivery>
	<cac:PaymentTerms><cbc:Note>30 Tage netto</cbc:Note></cac:PaymentTerms>
	<cac:TaxTotal>
		<cbc:TaxAmount currencyID="EUR">51.30</cbc:TaxAmount>
		<cac:TaxSubtotal>
			<cbc:TaxableAmount currencyID="EUR">270.00</cbc:TaxableAmount>
			<cbc:TaxAmount currencyID="EUR">51.30</cbc:TaxAmount>
			<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19.0</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
		</cac:TaxSubtotal>
	</cac:TaxTotal>
	<cac:AnticipatedMonetaryTotal>
		<cbc:LineExtensionAmount currencyID="EUR">270.00</cbc:LineExtensionAmount>
		<cbc:TaxExclusiveAmount currencyID="EUR">270.00</cbc:TaxExclusiveAmount>
		<cbc:TaxInclusiveAmount currencyID="EUR">321.30</cbc:TaxInclusiveAmount>
		<cbc:PrepaidAmount currencyID="EUR">0.00</cbc:PrepaidAmount>
		<cbc:PayableRoundingAmount currencyID="EUR">0.00</cbc:PayableRoundingAmount>
		<cbc:PayableAmount currencyID="EUR">321.30</cbc:PayableAmount>
	</cac:AnticipatedMonetaryTotal>
	${ublOrderLine('1', 'C62', '3.0', '50.00', '135.00', 'Beispielartikel', 'Beispielartikel in Blau', 'A-100')}
	${ublOrderLine('2', 'DAY', '1.5', '100.00', '135.00', 'Montage', 'Montage', 'M-1')}
</Order>`

const date = (value: string): string => `<udt:DateTimeString format="102">${value}</udt:DateTimeString>`

export const orderX = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:SCRDMCCBDACIOMessageStructure xmlns:rsm="urn:un:unece:uncefact:data:SCRDMCCBDACIOMessageStructure:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:128" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:128">
	<rsm:ExchangedDocumentContext>
		<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:order-x.eu:1p0:comfort</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
	</rsm:ExchangedDocumentContext>
	<rsm:ExchangedDocument>
		<ram:ID>B-2026-0007</ram:ID>
		<ram:TypeCode>220</ram:TypeCode>
		<ram:IssueDateTime>${date('20261205')}</ram:IssueDateTime>
		<ram:IncludedNote><ram:Content>Bitte die Lieferung avisieren.</ram:Content></ram:IncludedNote>
	</rsm:ExchangedDocument>
	<rsm:SupplyChainTradeTransaction>
		<ram:IncludedSupplyChainTradeLineItem>
			<ram:AssociatedDocumentLineDocument><ram:LineID>1</ram:LineID></ram:AssociatedDocumentLineDocument>
			<ram:SpecifiedTradeProduct><ram:SellerAssignedID>A-100</ram:SellerAssignedID><ram:Name>Beispielartikel</ram:Name></ram:SpecifiedTradeProduct>
			<ram:SpecifiedLineTradeAgreement>
				<ram:NetPriceProductTradePrice><ram:ChargeAmount>50.00</ram:ChargeAmount></ram:NetPriceProductTradePrice>
			</ram:SpecifiedLineTradeAgreement>
			<ram:SpecifiedLineTradeDelivery>
				<ram:PartialDeliveryAllowedIndicator><udt:Indicator>false</udt:Indicator></ram:PartialDeliveryAllowedIndicator>
				<ram:RequestedQuantity unitCode="C62">4</ram:RequestedQuantity>
				<ram:RequestedDeliverySupplyChainEvent><ram:OccurrenceDateTime>${date('20261218')}</ram:OccurrenceDateTime></ram:RequestedDeliverySupplyChainEvent>
			</ram:SpecifiedLineTradeDelivery>
			<ram:SpecifiedLineTradeSettlement>
				<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax>
				<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>200.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
			</ram:SpecifiedLineTradeSettlement>
		</ram:IncludedSupplyChainTradeLineItem>
		<ram:ApplicableHeaderTradeAgreement>
			<ram:BuyerReference>KST 4711</ram:BuyerReference>
			<ram:SellerTradeParty><ram:Name>Beispiel Lieferant GmbH</ram:Name></ram:SellerTradeParty>
			<ram:BuyerTradeParty>
				<ram:Name>Muster Kunde AG</ram:Name>
				<ram:PostalTradeAddress><ram:PostcodeCode>54321</ram:PostcodeCode><ram:LineOne>Kundenstraße 5</ram:LineOne><ram:CityName>Kundenhausen</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress>
			</ram:BuyerTradeParty>
			<ram:ApplicableTradeDeliveryTerms><ram:DeliveryTypeCode>DAP</ram:DeliveryTypeCode><ram:Description>frei Haus</ram:Description></ram:ApplicableTradeDeliveryTerms>
			<ram:QuotationReferencedDocument><ram:IssuerAssignedID>ANG-33</ram:IssuerAssignedID></ram:QuotationReferencedDocument>
		</ram:ApplicableHeaderTradeAgreement>
		<ram:ApplicableHeaderTradeDelivery>
			<ram:ShipToTradeParty><ram:Name>Lager Nord</ram:Name></ram:ShipToTradeParty>
			<ram:RequestedDeliverySupplyChainEvent>
				<ram:OccurrenceSpecifiedPeriod>
					<ram:StartDateTime>${date('20261215')}</ram:StartDateTime>
					<ram:EndDateTime>${date('20261219')}</ram:EndDateTime>
				</ram:OccurrenceSpecifiedPeriod>
			</ram:RequestedDeliverySupplyChainEvent>
		</ram:ApplicableHeaderTradeDelivery>
		<ram:ApplicableHeaderTradeSettlement>
			<ram:OrderCurrencyCode>EUR</ram:OrderCurrencyCode>
			<ram:SpecifiedTradePaymentTerms><ram:Description>30 Tage netto</ram:Description></ram:SpecifiedTradePaymentTerms>
			<ram:SpecifiedTradeSettlementHeaderMonetarySummation>
				<ram:LineTotalAmount>200.00</ram:LineTotalAmount>
				<ram:TaxBasisTotalAmount>200.00</ram:TaxBasisTotalAmount>
				<ram:TaxTotalAmount currencyID="EUR">38.00</ram:TaxTotalAmount>
				<ram:GrandTotalAmount>238.00</ram:GrandTotalAmount>
			</ram:SpecifiedTradeSettlementHeaderMonetarySummation>
		</ram:ApplicableHeaderTradeSettlement>
	</rsm:SupplyChainTradeTransaction>
</rsm:SCRDMCCBDACIOMessageStructure>`
