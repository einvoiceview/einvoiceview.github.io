// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// One invented invoice for each profile of ZUGFeRD 2 and Factur-X that has its own shape:
// MINIMUM and BASIC WL without lines, BASIC with lines. Each meets the schema and the rules of
// its profile. Parties, numbers and amounts are made up. EN 16931 and EXTENDED take the viewer's
// own sample invoice, src/samples/zugferd.xml, which is of the profile EN 16931; EXTENDED allows
// all that EN 16931 does.

import { readFileSync } from 'node:fs'

/** The profile EN 16931: the viewer's sample invoice. */
export const en16931Invoice = readFileSync(new URL('../../src/samples/zugferd.xml', import.meta.url), 'utf8')

/** The profile EXTENDED: the same invoice under the identifier of that profile. */
export const extendedInvoice = en16931Invoice.replace('urn:cen.eu:en16931:2017', 'urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended')

const HEAD =
	'<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"' +
	' xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"' +
	' xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">'

/** The profile MINIMUM: who, how much, and nothing about what for. */
export const minimumInvoice = `<?xml version="1.0" encoding="UTF-8"?>
${HEAD}
	<rsm:ExchangedDocumentContext>
		<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:factur-x.eu:1p0:minimum</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
	</rsm:ExchangedDocumentContext>
	<rsm:ExchangedDocument>
		<ram:ID>R-2026-0815</ram:ID>
		<ram:TypeCode>380</ram:TypeCode>
		<ram:IssueDateTime><udt:DateTimeString format="102">20261201</udt:DateTimeString></ram:IssueDateTime>
	</rsm:ExchangedDocument>
	<rsm:SupplyChainTradeTransaction>
		<ram:ApplicableHeaderTradeAgreement>
			<ram:SellerTradeParty>
				<ram:Name>Beispiel Lieferant GmbH</ram:Name>
				<ram:PostalTradeAddress><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress>
				<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">DE123456789</ram:ID></ram:SpecifiedTaxRegistration>
			</ram:SellerTradeParty>
			<ram:BuyerTradeParty><ram:Name>Muster Kunde AG</ram:Name></ram:BuyerTradeParty>
		</ram:ApplicableHeaderTradeAgreement>
		<ram:ApplicableHeaderTradeDelivery/>
		<ram:ApplicableHeaderTradeSettlement>
			<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
			<ram:SpecifiedTradeSettlementHeaderMonetarySummation>
				<ram:TaxBasisTotalAmount>190.00</ram:TaxBasisTotalAmount>
				<ram:TaxTotalAmount currencyID="EUR">36.10</ram:TaxTotalAmount>
				<ram:GrandTotalAmount>226.10</ram:GrandTotalAmount>
				<ram:DuePayableAmount>226.10</ram:DuePayableAmount>
			</ram:SpecifiedTradeSettlementHeaderMonetarySummation>
		</ram:ApplicableHeaderTradeSettlement>
	</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`

const PARTIES = `<ram:SellerTradeParty>
				<ram:Name>Beispiel Lieferant GmbH</ram:Name>
				<ram:PostalTradeAddress>
					<ram:PostcodeCode>12345</ram:PostcodeCode>
					<ram:LineOne>Musterweg 1</ram:LineOne>
					<ram:CityName>Musterstadt</ram:CityName>
					<ram:CountryID>DE</ram:CountryID>
				</ram:PostalTradeAddress>
				<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">DE123456789</ram:ID></ram:SpecifiedTaxRegistration>
			</ram:SellerTradeParty>
			<ram:BuyerTradeParty>
				<ram:Name>Muster Kunde AG</ram:Name>
				<ram:PostalTradeAddress>
					<ram:PostcodeCode>54321</ram:PostcodeCode>
					<ram:LineOne>Kundenstraße 5</ram:LineOne>
					<ram:CityName>Kundenhausen</ram:CityName>
					<ram:CountryID>DE</ram:CountryID>
				</ram:PostalTradeAddress>
			</ram:BuyerTradeParty>`

const SETTLEMENT = `<ram:ApplicableHeaderTradeSettlement>
			<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
			<ram:ApplicableTradeTax>
				<ram:CalculatedAmount>36.10</ram:CalculatedAmount>
				<ram:TypeCode>VAT</ram:TypeCode>
				<ram:BasisAmount>190.00</ram:BasisAmount>
				<ram:CategoryCode>S</ram:CategoryCode>
				<ram:RateApplicablePercent>19</ram:RateApplicablePercent>
			</ram:ApplicableTradeTax>
			<ram:SpecifiedTradePaymentTerms>
				<ram:DueDateDateTime><udt:DateTimeString format="102">20261231</udt:DateTimeString></ram:DueDateDateTime>
			</ram:SpecifiedTradePaymentTerms>
			<ram:SpecifiedTradeSettlementHeaderMonetarySummation>
				<ram:LineTotalAmount>190.00</ram:LineTotalAmount>
				<ram:TaxBasisTotalAmount>190.00</ram:TaxBasisTotalAmount>
				<ram:TaxTotalAmount currencyID="EUR">36.10</ram:TaxTotalAmount>
				<ram:GrandTotalAmount>226.10</ram:GrandTotalAmount>
				<ram:DuePayableAmount>226.10</ram:DuePayableAmount>
			</ram:SpecifiedTradeSettlementHeaderMonetarySummation>
		</ram:ApplicableHeaderTradeSettlement>`

const DELIVERY = `<ram:ApplicableHeaderTradeDelivery>
			<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">20261128</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>
		</ram:ApplicableHeaderTradeDelivery>`

const document = (guideline: string): string => `<rsm:ExchangedDocumentContext>
		<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${guideline}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
	</rsm:ExchangedDocumentContext>
	<rsm:ExchangedDocument>
		<ram:ID>R-2026-0815</ram:ID>
		<ram:TypeCode>380</ram:TypeCode>
		<ram:IssueDateTime><udt:DateTimeString format="102">20261201</udt:DateTimeString></ram:IssueDateTime>
	</rsm:ExchangedDocument>`

/** The profile BASIC WL: the whole head and foot of an invoice, without lines. */
export const basicWlInvoice = `<?xml version="1.0" encoding="UTF-8"?>
${HEAD}
	${document('urn:factur-x.eu:1p0:basicwl')}
	<rsm:SupplyChainTradeTransaction>
		<ram:ApplicableHeaderTradeAgreement>
			${PARTIES}
		</ram:ApplicableHeaderTradeAgreement>
		${DELIVERY}
		${SETTLEMENT}
	</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`

const line = (id: number, name: string, price: string, unit: string, quantity: string, total: string): string => `<ram:IncludedSupplyChainTradeLineItem>
			<ram:AssociatedDocumentLineDocument><ram:LineID>${id}</ram:LineID></ram:AssociatedDocumentLineDocument>
			<ram:SpecifiedTradeProduct><ram:Name>${name}</ram:Name></ram:SpecifiedTradeProduct>
			<ram:SpecifiedLineTradeAgreement>
				<ram:NetPriceProductTradePrice><ram:ChargeAmount>${price}</ram:ChargeAmount></ram:NetPriceProductTradePrice>
			</ram:SpecifiedLineTradeAgreement>
			<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${unit}">${quantity}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
			<ram:SpecifiedLineTradeSettlement>
				<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax>
				<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${total}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
			</ram:SpecifiedLineTradeSettlement>
		</ram:IncludedSupplyChainTradeLineItem>`

/** The profile BASIC: an invoice with lines, in the least the standard asks for. */
export const basicInvoice = `<?xml version="1.0" encoding="UTF-8"?>
${HEAD}
	${document('urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic')}
	<rsm:SupplyChainTradeTransaction>
		${line(1, 'Beratung', '70.00', 'HUR', '2', '140.00')}
		${line(2, 'Handbuch', '10.00', 'C62', '5', '50.00')}
		<ram:ApplicableHeaderTradeAgreement>
			${PARTIES}
		</ram:ApplicableHeaderTradeAgreement>
		${DELIVERY}
		${SETTLEMENT}
	</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`
