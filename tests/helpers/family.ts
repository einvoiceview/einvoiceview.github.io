// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Invented documents of the Peppol order family for the tests: an order response, a despatch
// advice and a catalogue, all about the same invented order.

const NAMESPACES =
	'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"'

export const orderResponse = `<?xml version="1.0" encoding="UTF-8"?>
<OrderResponse xmlns="urn:oasis:names:specification:ubl:schema:xsd:OrderResponse-2" ${NAMESPACES}>
	<cbc:CustomizationID>urn:fdc:peppol.eu:poacc:trns:order_response:3</cbc:CustomizationID>
	<cbc:ProfileID>urn:fdc:peppol.eu:poacc:bis:ordering:3</cbc:ProfileID>
	<cbc:ID>AB-2026-0042</cbc:ID>
	<cbc:SalesOrderID>AU-7001</cbc:SalesOrderID>
	<cbc:IssueDate>2026-12-02</cbc:IssueDate>
	<cbc:OrderResponseCode>CA</cbc:OrderResponseCode>
	<cbc:Note>Position 2 wird durch den Nachfolgeartikel ersetzt.</cbc:Note>
	<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
	<cac:OrderReference><cbc:ID>A-2026-0042</cbc:ID></cac:OrderReference>
	<cac:SellerSupplierParty>
		<cac:Party>
			<cbc:EndpointID schemeID="9930">DE123456789</cbc:EndpointID>
			<cac:PartyLegalEntity><cbc:RegistrationName>Beispiel Lieferant GmbH</cbc:RegistrationName></cac:PartyLegalEntity>
		</cac:Party>
	</cac:SellerSupplierParty>
	<cac:BuyerCustomerParty>
		<cac:Party>
			<cbc:EndpointID schemeID="0088">4012345000009</cbc:EndpointID>
			<cac:PartyIdentification><cbc:ID schemeID="0088">4012345000009</cbc:ID></cac:PartyIdentification>
		</cac:Party>
	</cac:BuyerCustomerParty>
	<cac:Delivery>
		<cac:PromisedDeliveryPeriod><cbc:StartDate>2026-12-15</cbc:StartDate><cbc:EndDate>2026-12-17</cbc:EndDate></cac:PromisedDeliveryPeriod>
	</cac:Delivery>
	<cac:OrderLine>
		<cac:LineItem>
			<cbc:ID>1</cbc:ID>
			<cbc:LineStatusCode>5</cbc:LineStatusCode>
			<cac:Item><cbc:Name>Beispielartikel</cbc:Name></cac:Item>
		</cac:LineItem>
		<cac:OrderLineReference><cbc:LineID>1</cbc:LineID></cac:OrderLineReference>
	</cac:OrderLine>
	<cac:OrderLine>
		<cac:LineItem>
			<cbc:ID>2</cbc:ID>
			<cbc:LineStatusCode>3</cbc:LineStatusCode>
			<cbc:Quantity unitCode="C62">8</cbc:Quantity>
			<cbc:MaximumBackorderQuantity unitCode="C62">2</cbc:MaximumBackorderQuantity>
			<cac:Item><cbc:Name>Montagesatz</cbc:Name></cac:Item>
		</cac:LineItem>
		<cac:SellerSubstitutedLineItem>
			<cbc:ID>2</cbc:ID>
			<cac:Item><cbc:Name>Montagesatz Plus</cbc:Name><cac:SellersItemIdentification><cbc:ID>MS-2</cbc:ID></cac:SellersItemIdentification></cac:Item>
		</cac:SellerSubstitutedLineItem>
		<cac:OrderLineReference><cbc:LineID>2</cbc:LineID></cac:OrderLineReference>
	</cac:OrderLine>
</OrderResponse>`

export const orderCancellation = `<?xml version="1.0" encoding="UTF-8"?>
<OrderCancellation xmlns="urn:oasis:names:specification:ubl:schema:xsd:OrderCancellation-2" ${NAMESPACES}>
	<cbc:CustomizationID>urn:fdc:peppol.eu:poacc:trns:order_cancellation:3</cbc:CustomizationID>
	<cbc:ID>ST-2026-0003</cbc:ID>
	<cbc:IssueDate>2026-12-03</cbc:IssueDate>
	<cbc:CancellationNote>Der Bedarf ist entfallen.</cbc:CancellationNote>
	<cac:OrderReference><cbc:ID>A-2026-0042</cbc:ID></cac:OrderReference>
	<cac:BuyerCustomerParty><cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>Muster Kunde AG</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:BuyerCustomerParty>
	<cac:SellerSupplierParty><cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>Beispiel Lieferant GmbH</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:SellerSupplierParty>
</OrderCancellation>`

function namedParty(name: string, street: string, postCode: string, city: string): string {
	return `<cac:Party>
			<cac:PartyName><cbc:Name>${name}</cbc:Name></cac:PartyName>
			<cac:PostalAddress>
				<cbc:StreetName>${street}</cbc:StreetName>
				<cbc:CityName>${city}</cbc:CityName>
				<cbc:PostalZone>${postCode}</cbc:PostalZone>
				<cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>
			</cac:PostalAddress>
		</cac:Party>`
}

export const despatchAdvice = `<?xml version="1.0" encoding="UTF-8"?>
<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2" ${NAMESPACES}>
	<cbc:CustomizationID>urn:fdc:peppol.eu:poacc:trns:despatch_advice:3</cbc:CustomizationID>
	<cbc:ProfileID>urn:fdc:peppol.eu:poacc:bis:despatch_advice:3</cbc:ProfileID>
	<cbc:ID>LA-2026-0100</cbc:ID>
	<cbc:IssueDate>2026-12-14</cbc:IssueDate>
	<cbc:Note>Anlieferung nur werktags.</cbc:Note>
	<cac:OrderReference><cbc:ID>A-2026-0042</cbc:ID></cac:OrderReference>
	<cac:DespatchSupplierParty>
		${namedParty('Beispiel Lieferant GmbH', 'Musterweg 1', '12345', 'Musterstadt')}
	</cac:DespatchSupplierParty>
	<cac:DeliveryCustomerParty>
		${namedParty('Muster Kunde AG', 'Kundenstraße 5', '54321', 'Kundenhausen')}
	</cac:DeliveryCustomerParty>
	<cac:Shipment>
		<cbc:ID>NA</cbc:ID>
		<cbc:GrossWeightMeasure unitCode="KGM">23.5</cbc:GrossWeightMeasure>
		<cac:Consignment>
			<cbc:ID>NA</cbc:ID>
			<cac:CarrierParty><cac:PartyName><cbc:Name>Schnell Spedition</cbc:Name></cac:PartyName></cac:CarrierParty>
		</cac:Consignment>
		<cac:Delivery>
			<cbc:TrackingID>TR-998877</cbc:TrackingID>
			<cac:EstimatedDeliveryPeriod><cbc:StartDate>2026-12-16</cbc:StartDate><cbc:EndDate>2026-12-16</cbc:EndDate></cac:EstimatedDeliveryPeriod>
			<cac:Despatch><cbc:ActualDespatchDate>2026-12-14</cbc:ActualDespatchDate></cac:Despatch>
		</cac:Delivery>
		<cac:TransportHandlingUnit><cbc:ID>340123450000000018</cbc:ID></cac:TransportHandlingUnit>
	</cac:Shipment>
	<cac:DespatchLine>
		<cbc:ID>1</cbc:ID>
		<cbc:DeliveredQuantity unitCode="C62">8</cbc:DeliveredQuantity>
		<cbc:OutstandingQuantity unitCode="C62">2</cbc:OutstandingQuantity>
		<cbc:OutstandingReason>Nachlieferung in KW 2</cbc:OutstandingReason>
		<cac:OrderLineReference><cbc:LineID>2</cbc:LineID></cac:OrderLineReference>
		<cac:Item>
			<cbc:Name>Montagesatz Plus</cbc:Name>
			<cac:SellersItemIdentification><cbc:ID>MS-2</cbc:ID></cac:SellersItemIdentification>
			<cac:ItemInstance>
				<cbc:BestBeforeDate>2028-06-30</cbc:BestBeforeDate>
				<cbc:SerialID>SN-1</cbc:SerialID>
				<cac:LotIdentification><cbc:LotNumberID>L-77</cbc:LotNumberID></cac:LotIdentification>
			</cac:ItemInstance>
		</cac:Item>
	</cac:DespatchLine>
</DespatchAdvice>`

export const catalogue = `<?xml version="1.0" encoding="UTF-8"?>
<Catalogue xmlns="urn:oasis:names:specification:ubl:schema:xsd:Catalogue-2" ${NAMESPACES}>
	<cbc:CustomizationID>urn:fdc:peppol.eu:poacc:trns:catalogue:3</cbc:CustomizationID>
	<cbc:ProfileID>urn:fdc:peppol.eu:poacc:bis:catalogue_only:3</cbc:ProfileID>
	<cbc:ID>KAT-2027</cbc:ID>
	<cbc:Name>Frühjahrskatalog 2027</cbc:Name>
	<cbc:IssueDate>2026-12-20</cbc:IssueDate>
	<cbc:VersionID>3</cbc:VersionID>
	<cac:ValidityPeriod><cbc:StartDate>2027-01-01</cbc:StartDate><cbc:EndDate>2027-06-30</cbc:EndDate></cac:ValidityPeriod>
	<cac:ProviderParty>
		<cbc:EndpointID schemeID="9930">DE123456789</cbc:EndpointID>
		<cac:PartyLegalEntity><cbc:RegistrationName>Beispiel Lieferant GmbH</cbc:RegistrationName></cac:PartyLegalEntity>
	</cac:ProviderParty>
	<cac:ReceiverParty>
		<cbc:EndpointID schemeID="9930">DE987654321</cbc:EndpointID>
		<cac:PartyLegalEntity><cbc:RegistrationName>Muster Kunde AG</cbc:RegistrationName></cac:PartyLegalEntity>
	</cac:ReceiverParty>
	<cac:CatalogueLine>
		<cbc:ID>1</cbc:ID>
		<cbc:OrderableIndicator>true</cbc:OrderableIndicator>
		<cbc:OrderableUnit>XBX</cbc:OrderableUnit>
		<cbc:ContentUnitQuantity unitCode="C62">12</cbc:ContentUnitQuantity>
		<cbc:MinimumOrderQuantity unitCode="XBX">2</cbc:MinimumOrderQuantity>
		<cac:RequiredItemLocationQuantity>
			<cbc:LeadTimeMeasure unitCode="DAY">3</cbc:LeadTimeMeasure>
			<cac:Price><cbc:PriceAmount currencyID="EUR">59.40</cbc:PriceAmount><cbc:BaseQuantity unitCode="XBX">1</cbc:BaseQuantity></cac:Price>
		</cac:RequiredItemLocationQuantity>
		<cac:Item>
			<cbc:Description>Montagesatz mit Schrauben und Dübeln</cbc:Description>
			<cbc:Name>Montagesatz Plus</cbc:Name>
			<cbc:Keyword>Montage</cbc:Keyword>
			<cbc:BrandName>Beispielmarke</cbc:BrandName>
			<cac:SellersItemIdentification><cbc:ID>MS-2</cbc:ID></cac:SellersItemIdentification>
			<cac:ManufacturersItemIdentification><cbc:ID>H-5001</cbc:ID></cac:ManufacturersItemIdentification>
			<cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>19</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
			<cac:ManufacturerParty><cac:PartyName><cbc:Name>Hersteller AG</cbc:Name></cac:PartyName></cac:ManufacturerParty>
		</cac:Item>
	</cac:CatalogueLine>
</Catalogue>`
