// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// Decides what the views of a despatch advice and of a catalogue say: which fields are shown in
// which group and under which name. Neither has term numbers: EN 16931 describes invoices only.

import type { Catalogue } from '../core/catalogue/index.ts'
import type { Despatch } from '../core/despatch/index.ts'
import type { Format } from './formatting.ts'
import type { InvoiceTexts } from './invoice-texts.ts'
import { createSharedFields, type Field } from './shared-fields.ts'

/** One line of a despatch advice, ready to show. */
export interface DespatchRow {
	id: string
	name: string
	description: string
	details: Field[]
	delivered: string
	outstanding: string
}

/** One line of a catalogue, ready to show. */
export interface CatalogueRow {
	id: string
	name: string
	description: string
	details: Field[]
	unit: string
	price: string
	priceNote: string
	vat: string
}

export interface DespatchPresenter {
	keyFacts(despatch: Despatch): Field[]
	detailFields(despatch: Despatch): Field[]
	rows(despatch: Despatch): DespatchRow[]
}

export interface CataloguePresenter {
	keyFacts(catalogue: Catalogue): Field[]
	detailFields(catalogue: Catalogue): Field[]
	/** The first lines of the catalogue, at most `limit` of them. */
	rows(catalogue: Catalogue, limit: number): CatalogueRow[]
}

export function createDespatchPresenter(texts: InvoiceTexts, format: Format): DespatchPresenter {
	const shared = createSharedFields(texts, format)
	const { add, date } = shared

	return {
		keyFacts(despatch) {
			const shipment = despatch.shipment
			const fields: Field[] = []
			add(fields, 'documentDate', '', date(despatch.issueDate))
			add(fields, 'despatchDate', '', date(shipment?.despatchDate ?? null))
			add(fields, 'expectedDelivery', '', shipment?.deliveryPeriod ? format.period(shipment.deliveryPeriod) : null)
			return fields
		},

		detailFields(despatch) {
			const shipment = despatch.shipment
			const fields: Field[] = []
			add(fields, 'referencedOrder', '', despatch.orderReference)
			if (shipment) {
				add(fields, 'shipmentId', '', shipment.id)
				add(fields, 'trackingId', '', shipment.trackingId)
				add(fields, 'carrier', '', shipment.carrier)
				add(fields, 'grossWeight', '', shipment.grossWeight ? format.quantity(shipment.grossWeight) : null)
				add(fields, 'grossVolume', '', shipment.grossVolume ? format.quantity(shipment.grossVolume) : null)
				add(fields, 'handlingUnits', '', shipment.handlingUnits.join(', '))
				add(fields, 'shipmentInformation', '', shipment.information)
			}
			return fields
		},

		rows(despatch) {
			return despatch.lines.map((line) => {
				const details: Field[] = []
				add(details, 'lineOrderReference', '', line.orderLineReference)
				details.push(...shared.itemFields(line, false))
				add(details, 'lotNumber', '', line.lotNumber)
				add(details, 'serialNumber', '', line.serialNumber)
				add(details, 'bestBefore', '', date(line.bestBefore))
				add(details, 'expiryDate', '', date(line.expiryDate))
				add(details, 'reason', '', line.outstandingReason)
				add(details, 'lineNote', '', line.note)
				return {
					id: line.id ?? '',
					name: line.name ?? '',
					description: shared.description(line),
					details,
					delivered: line.deliveredQuantity ? format.quantity(line.deliveredQuantity) : '',
					outstanding: line.outstandingQuantity ? format.quantity(line.outstandingQuantity) : '',
				}
			})
		},
	}
}

export function createCataloguePresenter(texts: InvoiceTexts, format: Format): CataloguePresenter {
	const shared = createSharedFields(texts, format)
	const { add, date, label } = shared

	return {
		keyFacts(catalogue) {
			const fields: Field[] = []
			add(fields, 'documentDate', '', date(catalogue.issueDate))
			add(fields, 'catalogueVersion', '', catalogue.version)
			add(fields, 'valid', '', catalogue.validity ? format.period(catalogue.validity) : null)
			return fields
		},

		detailFields(catalogue) {
			const fields: Field[] = []
			add(fields, 'contractReference', '', catalogue.contractReference)
			return fields
		},

		rows(catalogue, limit) {
			return catalogue.lines.slice(0, limit).map((line) => {
				const details = shared.itemFields(line, false)
				add(details, 'manufacturer', '', line.manufacturer)
				add(details, 'manufacturerItemId', '', line.manufacturerItemId)
				add(details, 'brand', '', line.brand)
				add(details, 'contents', '', line.contentQuantity ? format.quantity(line.contentQuantity) : null)
				add(details, 'minimumOrder', '', line.minimumOrderQuantity ? format.quantity(line.minimumOrderQuantity) : null)
				add(details, 'maximumOrder', '', line.maximumOrderQuantity ? format.quantity(line.maximumOrderQuantity) : null)
				add(details, 'leadTime', '', line.leadTime ? format.quantity(line.leadTime) : null)
				add(details, 'warranty', '', line.warranty)
				add(details, 'orderable', '', line.orderable === null ? null : label(line.orderable ? 'yes' : 'no'))
				add(details, 'valid', '', line.validity ? format.period(line.validity) : null)
				add(details, 'keywords', '', line.keywords.join(', '))
				const base = line.priceBaseQuantity
				return {
					id: line.id ?? '',
					name: line.name ?? '',
					description: shared.description(line),
					details,
					unit: line.orderableUnit ? format.unit(line.orderableUnit) : '',
					price: line.price ? format.amount(line.price) : '',
					priceNote: base && Number(base.value) !== 1 ? `${label('priceBase')} ${format.quantity(base)}` : '',
					vat: shared.vatText(line.vatCategory, line.vatRate),
				}
			})
		},
	}
}
