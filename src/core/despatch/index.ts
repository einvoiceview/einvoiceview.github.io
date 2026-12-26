// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// A despatch advice: the seller's notice that goods are on their way, with what was sent, in
// which shipment, and what is still outstanding. Read from the UBL 2 syntax as Peppol BIS
// defines it. It is built from the same parts as invoice and order (../invoice/model.ts).

import type { Detection } from '../detect.ts'
import { child, children, descend, isoDate, quantity, textAt } from '../invoice/dom.ts'
import type { Attachment, ItemInfo, Note, Party, Period, Quantity } from '../invoice/model.ts'
import { attachment, itemInfo, notes, party, startEnd } from '../invoice/ubl.ts'

export interface DespatchLine extends ItemInfo {
	id: string | null
	note: string | null
	deliveredQuantity: Quantity | null
	outstandingQuantity: Quantity | null
	outstandingReason: string | null
	/** The line of the order that this line delivers. */
	orderLineReference: string | null
	lotNumber: string | null
	serialNumber: string | null
	bestBefore: string | null
	expiryDate: string | null
}

export interface Shipment {
	id: string | null
	information: string | null
	carrier: string | null
	trackingId: string | null
	despatchDate: string | null
	/** When the goods are expected to arrive. */
	deliveryPeriod: Period | null
	grossWeight: Quantity | null
	grossVolume: Quantity | null
	/** The identifiers of the pallets, parcels or other units the shipment consists of. */
	handlingUnits: string[]
}

export interface Despatch {
	number: string | null
	issueDate: string | null
	notes: Note[]
	orderReference: string | null
	/** Who sends the goods. */
	supplier: Party | null
	/** Who receives the goods. */
	recipient: Party | null
	buyer: Party | null
	seller: Party | null
	shipment: Shipment | null
	attachments: Attachment[]
	lines: DespatchLine[]
}

// Peppol requires an identifier where a shipment has none, and "NA" is what is written then.
function unlessPlaceholder(value: string | null): string | null {
	return value === 'NA' ? null : value
}

function parseUblDespatch(document: Document): Despatch {
	const root = document.documentElement
	const shipment = child(root, 'Shipment')
	const delivery = child(shipment, 'Delivery')

	return {
		number: textAt(root, 'ID'),
		issueDate: isoDate(textAt(root, 'IssueDate')),
		notes: notes(root),
		orderReference: textAt(root, 'OrderReference', 'ID'),
		supplier: party(descend(root, 'DespatchSupplierParty', 'Party')),
		recipient: party(descend(root, 'DeliveryCustomerParty', 'Party')),
		buyer: party(descend(root, 'BuyerCustomerParty', 'Party')),
		seller: party(descend(root, 'SellerSupplierParty', 'Party')),
		shipment: shipment
			? {
					id: unlessPlaceholder(textAt(shipment, 'ID')),
					information: textAt(shipment, 'Information') ?? textAt(shipment, 'Consignment', 'Information'),
					carrier: textAt(shipment, 'Consignment', 'CarrierParty', 'PartyName', 'Name'),
					trackingId: textAt(delivery, 'TrackingID'),
					despatchDate: isoDate(textAt(delivery, 'Despatch', 'ActualDespatchDate')),
					deliveryPeriod: startEnd(child(delivery, 'EstimatedDeliveryPeriod')),
					grossWeight: quantity(child(shipment, 'GrossWeightMeasure')),
					grossVolume: quantity(child(shipment, 'GrossVolumeMeasure')),
					handlingUnits: children(shipment, 'TransportHandlingUnit')
						.map((unit) => textAt(unit, 'ID'))
						.filter((id): id is string => id !== null),
				}
			: null,
		attachments: children(root, 'AdditionalDocumentReference').map(attachment),
		lines: children(root, 'DespatchLine').map((line) => {
			const item = child(line, 'Item')
			const instance = child(item, 'ItemInstance')
			const lot = child(instance, 'LotIdentification')
			return {
				...itemInfo(item),
				id: textAt(line, 'ID'),
				note: textAt(line, 'Note'),
				deliveredQuantity: quantity(child(line, 'DeliveredQuantity')),
				outstandingQuantity: quantity(child(line, 'OutstandingQuantity')),
				outstandingReason: textAt(line, 'OutstandingReason'),
				orderLineReference: unlessPlaceholder(textAt(line, 'OrderLineReference', 'LineID')),
				lotNumber: textAt(lot, 'LotNumberID'),
				serialNumber: textAt(instance, 'SerialID'),
				bestBefore: isoDate(textAt(instance, 'BestBeforeDate')),
				expiryDate: isoDate(textAt(lot, 'ExpiryDate')),
			}
		}),
	}
}

/** The document as a despatch advice, or null for any other document. */
export function parseDespatch(document: Document, detection: Detection): Despatch | null {
	return detection.syntax === 'ubl' && detection.kind === 'despatchAdvice' ? parseUblDespatch(document) : null
}
