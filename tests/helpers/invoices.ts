// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// One invented invoice, written twice: in the Cross Industry Invoice syntax and in UBL. Both files
// say the same thing, so the two readers have to return the same invoice for them.

/** "Leistungsnachweis" as base64: the content of the attached file. */
export const ATTACHMENT_BASE64 = 'TGVpc3R1bmdzbmFjaHdlaXM='

export const pairedCiiInvoice = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
	<rsm:ExchangedDocumentContext>
		<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
	</rsm:ExchangedDocumentContext>
	<rsm:ExchangedDocument>
		<ram:ID>R-2026-0815</ram:ID>
		<ram:TypeCode>380</ram:TypeCode>
		<ram:IssueDateTime><udt:DateTimeString format="102">20261201</udt:DateTimeString></ram:IssueDateTime>
		<ram:IncludedNote><ram:Content>Vielen Dank für Ihren Auftrag.</ram:Content><ram:SubjectCode>AAI</ram:SubjectCode></ram:IncludedNote>
	</rsm:ExchangedDocument>
	<rsm:SupplyChainTradeTransaction>
		<ram:IncludedSupplyChainTradeLineItem>
			<ram:AssociatedDocumentLineDocument><ram:LineID>1</ram:LineID></ram:AssociatedDocumentLineDocument>
			<ram:SpecifiedTradeProduct>
				<ram:SellerAssignedID>B-1</ram:SellerAssignedID>
				<ram:Name>Beratung</ram:Name>
				<ram:Description>Beratung vor Ort</ram:Description>
			</ram:SpecifiedTradeProduct>
			<ram:SpecifiedLineTradeAgreement>
				<ram:NetPriceProductTradePrice><ram:ChargeAmount>80.00</ram:ChargeAmount></ram:NetPriceProductTradePrice>
			</ram:SpecifiedLineTradeAgreement>
			<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="HUR">2</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
			<ram:SpecifiedLineTradeSettlement>
				<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax>
				<ram:SpecifiedTradeAllowanceCharge>
					<ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>
					<ram:ActualAmount>10.00</ram:ActualAmount>
					<ram:Reason>Rabatt</ram:Reason>
				</ram:SpecifiedTradeAllowanceCharge>
				<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>150.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
			</ram:SpecifiedLineTradeSettlement>
		</ram:IncludedSupplyChainTradeLineItem>
		<ram:IncludedSupplyChainTradeLineItem>
			<ram:AssociatedDocumentLineDocument>
				<ram:LineID>2</ram:LineID>
				<ram:IncludedNote><ram:Content>Lieferung per Post</ram:Content></ram:IncludedNote>
			</ram:AssociatedDocumentLineDocument>
			<ram:SpecifiedTradeProduct>
				<ram:GlobalID schemeID="0160">4012345678901</ram:GlobalID>
				<ram:SellerAssignedID>H-7</ram:SellerAssignedID>
				<ram:BuyerAssignedID>KH-7</ram:BuyerAssignedID>
				<ram:Name>Handbuch</ram:Name>
				<ram:ApplicableProductCharacteristic><ram:Description>Einband</ram:Description><ram:Value>fest</ram:Value></ram:ApplicableProductCharacteristic>
				<ram:DesignatedProductClassification><ram:ClassCode listID="STI">22110000</ram:ClassCode></ram:DesignatedProductClassification>
				<ram:OriginTradeCountry><ram:ID>DE</ram:ID></ram:OriginTradeCountry>
			</ram:SpecifiedTradeProduct>
			<ram:SpecifiedLineTradeAgreement>
				<ram:BuyerOrderReferencedDocument><ram:LineID>3</ram:LineID></ram:BuyerOrderReferencedDocument>
				<ram:NetPriceProductTradePrice><ram:ChargeAmount>10.00</ram:ChargeAmount></ram:NetPriceProductTradePrice>
			</ram:SpecifiedLineTradeAgreement>
			<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="C62">5</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
			<ram:SpecifiedLineTradeSettlement>
				<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax>
				<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>50.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
			</ram:SpecifiedLineTradeSettlement>
		</ram:IncludedSupplyChainTradeLineItem>
		<ram:ApplicableHeaderTradeAgreement>
			<ram:BuyerReference>04011000-12345-03</ram:BuyerReference>
			<ram:SellerTradeParty>
				<ram:ID>L-100</ram:ID>
				<ram:Name>Beispiel Lieferant GmbH</ram:Name>
				<ram:Description>Geschäftsführerin: Erika Beispiel</ram:Description>
				<ram:SpecifiedLegalOrganization>
					<ram:ID>HRB 12345</ram:ID>
					<ram:TradingBusinessName>Beispiel Handel</ram:TradingBusinessName>
				</ram:SpecifiedLegalOrganization>
				<ram:DefinedTradeContact>
					<ram:PersonName>Erika Beispiel</ram:PersonName>
					<ram:TelephoneUniversalCommunication><ram:CompleteNumber>+49 30 1234567</ram:CompleteNumber></ram:TelephoneUniversalCommunication>
					<ram:EmailURIUniversalCommunication><ram:URIID>erika@lieferant.example</ram:URIID></ram:EmailURIUniversalCommunication>
				</ram:DefinedTradeContact>
				<ram:PostalTradeAddress>
					<ram:PostcodeCode>12345</ram:PostcodeCode>
					<ram:LineOne>Musterweg 1</ram:LineOne>
					<ram:LineTwo>Hof 2</ram:LineTwo>
					<ram:CityName>Musterstadt</ram:CityName>
					<ram:CountryID>DE</ram:CountryID>
				</ram:PostalTradeAddress>
				<ram:URIUniversalCommunication><ram:URIID schemeID="EM">rechnung@lieferant.example</ram:URIID></ram:URIUniversalCommunication>
				<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">DE123456789</ram:ID></ram:SpecifiedTaxRegistration>
				<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">12/345/67890</ram:ID></ram:SpecifiedTaxRegistration>
			</ram:SellerTradeParty>
			<ram:BuyerTradeParty>
				<ram:ID>K-200</ram:ID>
				<ram:Name>Muster Kunde AG</ram:Name>
				<ram:PostalTradeAddress>
					<ram:PostcodeCode>54321</ram:PostcodeCode>
					<ram:LineOne>Kundenstraße 5</ram:LineOne>
					<ram:CityName>Kundenhausen</ram:CityName>
					<ram:CountryID>DE</ram:CountryID>
				</ram:PostalTradeAddress>
				<ram:URIUniversalCommunication><ram:URIID schemeID="EM">einkauf@kunde.example</ram:URIID></ram:URIUniversalCommunication>
				<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">DE987654321</ram:ID></ram:SpecifiedTaxRegistration>
			</ram:BuyerTradeParty>
			<ram:SellerOrderReferencedDocument><ram:IssuerAssignedID>A-0042</ram:IssuerAssignedID></ram:SellerOrderReferencedDocument>
			<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>B-4711</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>
			<ram:ContractReferencedDocument><ram:IssuerAssignedID>V-17</ram:IssuerAssignedID></ram:ContractReferencedDocument>
			<ram:AdditionalReferencedDocument>
				<ram:IssuerAssignedID>ANL-1</ram:IssuerAssignedID>
				<ram:TypeCode>916</ram:TypeCode>
				<ram:Name>Leistungsnachweis</ram:Name>
				<ram:AttachmentBinaryObject mimeCode="text/plain" filename="nachweis.txt">${ATTACHMENT_BASE64}</ram:AttachmentBinaryObject>
			</ram:AdditionalReferencedDocument>
			<ram:SpecifiedProcuringProject><ram:ID>P-9</ram:ID><ram:Name>Projekt Neun</ram:Name></ram:SpecifiedProcuringProject>
		</ram:ApplicableHeaderTradeAgreement>
		<ram:ApplicableHeaderTradeDelivery>
			<ram:ShipToTradeParty>
				<ram:Name>Lager Nord</ram:Name>
				<ram:PostalTradeAddress>
					<ram:PostcodeCode>54321</ram:PostcodeCode>
					<ram:LineOne>Rampe 3</ram:LineOne>
					<ram:CityName>Kundenhausen</ram:CityName>
					<ram:CountryID>DE</ram:CountryID>
				</ram:PostalTradeAddress>
			</ram:ShipToTradeParty>
			<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">20261128</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>
		</ram:ApplicableHeaderTradeDelivery>
		<ram:ApplicableHeaderTradeSettlement>
			<ram:PaymentReference>R-2026-0815</ram:PaymentReference>
			<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
			<ram:SpecifiedTradeSettlementPaymentMeans>
				<ram:TypeCode>58</ram:TypeCode>
				<ram:Information>SEPA-Überweisung</ram:Information>
				<ram:PayeePartyCreditorFinancialAccount>
					<ram:IBANID>DE02120300000000202051</ram:IBANID>
					<ram:AccountName>Beispiel Lieferant GmbH</ram:AccountName>
				</ram:PayeePartyCreditorFinancialAccount>
				<ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>BYLADEM1001</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>
			</ram:SpecifiedTradeSettlementPaymentMeans>
			<ram:ApplicableTradeTax>
				<ram:CalculatedAmount>36.10</ram:CalculatedAmount>
				<ram:TypeCode>VAT</ram:TypeCode>
				<ram:BasisAmount>190.00</ram:BasisAmount>
				<ram:CategoryCode>S</ram:CategoryCode>
				<ram:RateApplicablePercent>19</ram:RateApplicablePercent>
			</ram:ApplicableTradeTax>
			<ram:BillingSpecifiedPeriod>
				<ram:StartDateTime><udt:DateTimeString format="102">20261101</udt:DateTimeString></ram:StartDateTime>
				<ram:EndDateTime><udt:DateTimeString format="102">20261130</udt:DateTimeString></ram:EndDateTime>
			</ram:BillingSpecifiedPeriod>
			<ram:SpecifiedTradeAllowanceCharge>
				<ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>
				<ram:CalculationPercent>5</ram:CalculationPercent>
				<ram:BasisAmount>200.00</ram:BasisAmount>
				<ram:ActualAmount>10.00</ram:ActualAmount>
				<ram:ReasonCode>95</ram:ReasonCode>
				<ram:Reason>Treuerabatt</ram:Reason>
				<ram:CategoryTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:CategoryTradeTax>
			</ram:SpecifiedTradeAllowanceCharge>
			<ram:SpecifiedTradePaymentTerms>
				<ram:Description>Zahlbar innerhalb von 30 Tagen ohne Abzug.</ram:Description>
				<ram:DueDateDateTime><udt:DateTimeString format="102">20261231</udt:DateTimeString></ram:DueDateDateTime>
			</ram:SpecifiedTradePaymentTerms>
			<ram:SpecifiedTradeSettlementHeaderMonetarySummation>
				<ram:LineTotalAmount>200.00</ram:LineTotalAmount>
				<ram:AllowanceTotalAmount>10.00</ram:AllowanceTotalAmount>
				<ram:TaxBasisTotalAmount>190.00</ram:TaxBasisTotalAmount>
				<ram:TaxTotalAmount currencyID="EUR">36.10</ram:TaxTotalAmount>
				<ram:GrandTotalAmount>226.10</ram:GrandTotalAmount>
				<ram:DuePayableAmount>226.10</ram:DuePayableAmount>
			</ram:SpecifiedTradeSettlementHeaderMonetarySummation>
		</ram:ApplicableHeaderTradeSettlement>
	</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`

export const pairedUblInvoice = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
	<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>
	<cbc:ID>R-2026-0815</cbc:ID>
	<cbc:IssueDate>2026-12-01</cbc:IssueDate>
	<cbc:DueDate>2026-12-31</cbc:DueDate>
	<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
	<cbc:Note>#AAI#Vielen Dank für Ihren Auftrag.</cbc:Note>
	<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
	<cbc:BuyerReference>04011000-12345-03</cbc:BuyerReference>
	<cac:InvoicePeriod><cbc:StartDate>2026-11-01</cbc:StartDate><cbc:EndDate>2026-11-30</cbc:EndDate></cac:InvoicePeriod>
	<cac:OrderReference><cbc:ID>B-4711</cbc:ID><cbc:SalesOrderID>A-0042</cbc:SalesOrderID></cac:OrderReference>
	<cac:ContractDocumentReference><cbc:ID>V-17</cbc:ID></cac:ContractDocumentReference>
	<cac:AdditionalDocumentReference>
		<cbc:ID>ANL-1</cbc:ID>
		<cbc:DocumentDescription>Leistungsnachweis</cbc:DocumentDescription>
		<cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain" filename="nachweis.txt">${ATTACHMENT_BASE64}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment>
	</cac:AdditionalDocumentReference>
	<cac:ProjectReference><cbc:ID>P-9</cbc:ID></cac:ProjectReference>
	<cac:AccountingSupplierParty>
		<cac:Party>
			<cbc:EndpointID schemeID="EM">rechnung@lieferant.example</cbc:EndpointID>
			<cac:PartyIdentification><cbc:ID>L-100</cbc:ID></cac:PartyIdentification>
			<cac:PartyName><cbc:Name>Beispiel Handel</cbc:Name></cac:PartyName>
			<cac:PostalAddress>
				<cbc:StreetName>Musterweg 1</cbc:StreetName>
				<cbc:AdditionalStreetName>Hof 2</cbc:AdditionalStreetName>
				<cbc:CityName>Musterstadt</cbc:CityName>
				<cbc:PostalZone>12345</cbc:PostalZone>
				<cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>
			</cac:PostalAddress>
			<cac:PartyTaxScheme><cbc:CompanyID>DE123456789</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
			<cac:PartyTaxScheme><cbc:CompanyID>12/345/67890</cbc:CompanyID><cac:TaxScheme><cbc:ID>FC</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
			<cac:PartyLegalEntity>
				<cbc:RegistrationName>Beispiel Lieferant GmbH</cbc:RegistrationName>
				<cbc:CompanyID>HRB 12345</cbc:CompanyID>
				<cbc:CompanyLegalForm>Geschäftsführerin: Erika Beispiel</cbc:CompanyLegalForm>
			</cac:PartyLegalEntity>
			<cac:Contact>
				<cbc:Name>Erika Beispiel</cbc:Name>
				<cbc:Telephone>+49 30 1234567</cbc:Telephone>
				<cbc:ElectronicMail>erika@lieferant.example</cbc:ElectronicMail>
			</cac:Contact>
		</cac:Party>
	</cac:AccountingSupplierParty>
	<cac:AccountingCustomerParty>
		<cac:Party>
			<cbc:EndpointID schemeID="EM">einkauf@kunde.example</cbc:EndpointID>
			<cac:PartyIdentification><cbc:ID>K-200</cbc:ID></cac:PartyIdentification>
			<cac:PostalAddress>
				<cbc:StreetName>Kundenstraße 5</cbc:StreetName>
				<cbc:CityName>Kundenhausen</cbc:CityName>
				<cbc:PostalZone>54321</cbc:PostalZone>
				<cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>
			</cac:PostalAddress>
			<cac:PartyTaxScheme><cbc:CompanyID>DE987654321</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
			<cac:PartyLegalEntity><cbc:RegistrationName>Muster Kunde AG</cbc:RegistrationName></cac:PartyLegalEntity>
		</cac:Party>
	</cac:AccountingCustomerParty>
	<cac:Delivery>
		<cbc:ActualDeliveryDate>2026-11-28</cbc:ActualDeliveryDate>
		<cac:DeliveryLocation>
			<cac:Address>
				<cbc:StreetName>Rampe 3</cbc:StreetName>
				<cbc:CityName>Kundenhausen</cbc:CityName>
				<cbc:PostalZone>54321</cbc:PostalZone>
				<cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>
			</cac:Address>
		</cac:DeliveryLocation>
		<cac:DeliveryParty><cac:PartyName><cbc:Name>Lager Nord</cbc:Name></cac:PartyName></cac:DeliveryParty>
	</cac:Delivery>
	<cac:PaymentMeans>
		<cbc:PaymentMeansCode name="SEPA-Überweisung">58</cbc:PaymentMeansCode>
		<cbc:PaymentID>R-2026-0815</cbc:PaymentID>
		<cac:PayeeFinancialAccount>
			<cbc:ID>DE02120300000000202051</cbc:ID>
			<cbc:Name>Beispiel Lieferant GmbH</cbc:Name>
			<cac:FinancialInstitutionBranch><cbc:ID>BYLADEM1001</cbc:ID></cac:FinancialInstitutionBranch>
		</cac:PayeeFinancialAccount>
	</cac:PaymentMeans>
	<cac:PaymentTerms><cbc:Note>Zahlbar innerhalb von 30 Tagen ohne Abzug.</cbc:Note></cac:PaymentTerms>
	<cac:AllowanceCharge>
		<cbc:ChargeIndicator>false</cbc:ChargeIndicator>
		<cbc:AllowanceChargeReasonCode>95</cbc:AllowanceChargeReasonCode>
		<cbc:AllowanceChargeReason>Treuerabatt</cbc:AllowanceChargeReason>
		<cbc:MultiplierFactorNumeric>5</cbc:MultiplierFactorNumeric>
		<cbc:Amount currencyID="EUR">10.00</cbc:Amount>
		<cbc:BaseAmount currencyID="EUR">200.00</cbc:BaseAmount>
		<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
	</cac:AllowanceCharge>
	<cac:TaxTotal>
		<cbc:TaxAmount currencyID="EUR">36.10</cbc:TaxAmount>
		<cac:TaxSubtotal>
			<cbc:TaxableAmount currencyID="EUR">190.00</cbc:TaxableAmount>
			<cbc:TaxAmount currencyID="EUR">36.10</cbc:TaxAmount>
			<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
		</cac:TaxSubtotal>
	</cac:TaxTotal>
	<cac:LegalMonetaryTotal>
		<cbc:LineExtensionAmount currencyID="EUR">200.00</cbc:LineExtensionAmount>
		<cbc:TaxExclusiveAmount currencyID="EUR">190.00</cbc:TaxExclusiveAmount>
		<cbc:TaxInclusiveAmount currencyID="EUR">226.10</cbc:TaxInclusiveAmount>
		<cbc:AllowanceTotalAmount currencyID="EUR">10.00</cbc:AllowanceTotalAmount>
		<cbc:PayableAmount currencyID="EUR">226.10</cbc:PayableAmount>
	</cac:LegalMonetaryTotal>
	<cac:InvoiceLine>
		<cbc:ID>1</cbc:ID>
		<cbc:InvoicedQuantity unitCode="HUR">2</cbc:InvoicedQuantity>
		<cbc:LineExtensionAmount currencyID="EUR">150.00</cbc:LineExtensionAmount>
		<cac:AllowanceCharge>
			<cbc:ChargeIndicator>false</cbc:ChargeIndicator>
			<cbc:AllowanceChargeReason>Rabatt</cbc:AllowanceChargeReason>
			<cbc:Amount currencyID="EUR">10.00</cbc:Amount>
		</cac:AllowanceCharge>
		<cac:Item>
			<cbc:Description>Beratung vor Ort</cbc:Description>
			<cbc:Name>Beratung</cbc:Name>
			<cac:SellersItemIdentification><cbc:ID>B-1</cbc:ID></cac:SellersItemIdentification>
			<cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
		</cac:Item>
		<cac:Price><cbc:PriceAmount currencyID="EUR">80.00</cbc:PriceAmount></cac:Price>
	</cac:InvoiceLine>
	<cac:InvoiceLine>
		<cbc:ID>2</cbc:ID>
		<cbc:Note>Lieferung per Post</cbc:Note>
		<cbc:InvoicedQuantity unitCode="C62">5</cbc:InvoicedQuantity>
		<cbc:LineExtensionAmount currencyID="EUR">50.00</cbc:LineExtensionAmount>
		<cac:OrderLineReference><cbc:LineID>3</cbc:LineID></cac:OrderLineReference>
		<cac:Item>
			<cbc:Name>Handbuch</cbc:Name>
			<cac:BuyersItemIdentification><cbc:ID>KH-7</cbc:ID></cac:BuyersItemIdentification>
			<cac:SellersItemIdentification><cbc:ID>H-7</cbc:ID></cac:SellersItemIdentification>
			<cac:StandardItemIdentification><cbc:ID schemeID="0160">4012345678901</cbc:ID></cac:StandardItemIdentification>
			<cac:OriginCountry><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:OriginCountry>
			<cac:CommodityClassification><cbc:ItemClassificationCode listID="STI">22110000</cbc:ItemClassificationCode></cac:CommodityClassification>
			<cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
			<cac:AdditionalItemProperty><cbc:Name>Einband</cbc:Name><cbc:Value>fest</cbc:Value></cac:AdditionalItemProperty>
		</cac:Item>
		<cac:Price><cbc:PriceAmount currencyID="EUR">10.00</cbc:PriceAmount></cac:Price>
	</cac:InvoiceLine>
</Invoice>`
