// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// A catalogue: the items a seller offers, with their prices and how they can be ordered. Read
// from the UBL 2 syntax as Peppol BIS defines it. It is built from the same parts as invoice and
// order (../invoice/model.ts).

import type { Detection } from '../detect.ts'
import { amount, child, children, descend, isoDate, present, quantity, text, textAt } from '../invoice/dom.ts'
import type { Amount, ItemInfo, Party, Period, Quantity } from '../invoice/model.ts'
import { itemInfo, party, startEnd } from '../invoice/ubl.ts'

export interface CatalogueLine extends ItemInfo {
	id: string | null
	/** Whether the item can be ordered. Null when the catalogue does not say. */
	orderable: boolean | null
	/** The unit the item is ordered in (UN/ECE Recommendation 20 or 21). */
	orderableUnit: string | null
	/** How much of the item one orderable unit holds. */
	contentQuantity: Quantity | null
	minimumOrderQuantity: Quantity | null
	maximumOrderQuantity: Quantity | null
	warranty: string | null
	price: Amount | null
	priceBaseQuantity: Quantity | null
	leadTime: Quantity | null
	manufacturer: string | null
	manufacturerItemId: string | null
	brand: string | null
	keywords: string[]
	validity: Period | null
}

export interface Catalogue {
	number: string | null
	name: string | null
	issueDate: string | null
	version: string | null
	validity: Period | null
	contractReference: string | null
	/** Who sends the catalogue. */
	provider: Party | null
	/** Who receives the catalogue. */
	receiver: Party | null
	seller: Party | null
	customer: Party | null
	lines: CatalogueLine[]
}

function flag(value: string | null): boolean | null {
	return value === null ? null : value === 'true'
}

function parseUblCatalogue(document: Document): Catalogue {
	const root = document.documentElement

	return {
		number: textAt(root, 'ID'),
		name: textAt(root, 'Name'),
		issueDate: isoDate(textAt(root, 'IssueDate')),
		version: textAt(root, 'VersionID'),
		validity: startEnd(child(root, 'ValidityPeriod')),
		contractReference: textAt(root, 'ReferencedContract', 'ID'),
		// provider and receiver are parties themselves; seller and customer hold one
		provider: party(child(root, 'ProviderParty')),
		receiver: party(child(root, 'ReceiverParty')),
		seller: party(descend(root, 'SellerSupplierParty', 'Party')),
		customer: party(descend(root, 'ContractorCustomerParty', 'Party')),
		lines: children(root, 'CatalogueLine').map((line) => {
			const item = child(line, 'Item')
			// price and delivery time can differ by place; the first statement is shown
			const location = child(line, 'RequiredItemLocationQuantity')
			const price = child(location, 'Price')
			return {
				...itemInfo(item),
				id: textAt(line, 'ID'),
				orderable: flag(textAt(line, 'OrderableIndicator')),
				orderableUnit: textAt(line, 'OrderableUnit'),
				contentQuantity: quantity(child(line, 'ContentUnitQuantity')),
				minimumOrderQuantity: quantity(child(line, 'MinimumOrderQuantity')),
				maximumOrderQuantity: quantity(child(line, 'MaximumOrderQuantity')),
				warranty: textAt(line, 'WarrantyInformation'),
				// a catalogue has no currency of its own; every price names its currency
				price: amount(child(price, 'PriceAmount'), null),
				priceBaseQuantity: quantity(child(price, 'BaseQuantity')),
				leadTime: quantity(child(location, 'LeadTimeMeasure')),
				manufacturer: textAt(item, 'ManufacturerParty', 'PartyName', 'Name'),
				manufacturerItemId: textAt(item, 'ManufacturersItemIdentification', 'ID'),
				brand: textAt(item, 'BrandName'),
				keywords: children(item, 'Keyword')
					.map((keyword) => text(keyword))
					.filter(present),
				validity: startEnd(child(line, 'LineValidityPeriod')),
			}
		}),
	}
}

/** The document as a catalogue, or null for any other document. */
export function parseCatalogue(document: Document, detection: Detection): Catalogue | null {
	return detection.syntax === 'ubl' && detection.kind === 'catalogue' ? parseUblCatalogue(document) : null
}
