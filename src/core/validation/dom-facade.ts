// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// How the engine reads the document it checks. The engine has its own way; this one gives the
// same answers faster, in two places that decide how long a long invoice takes:
//
// - To put nodes into document order, the engine compares them two at a time, and for every
//   comparison it asks for the children of the two nodes' common parent. Its own way of answering
//   copies the list of children each time. For two lines of an invoice the common parent is the
//   invoice, so with a thousand lines every comparison copied some two thousand entries, many
//   thousand times per rule. Here the children of a parent that has many are listed once per
//   check and handed out again.
// - When the engine walks from child to child it says what it is after ("elements", "elements
//   named ID"), as a hint called a bucket. Its own way of telling whether a node fits builds a
//   list of all buckets of that node, for every node it passes. Here the node is looked at
//   directly.

import type { Bucket, IDomFacade } from 'fontoxpath'
import { engine } from './engine.ts'

type EngineNode = Parameters<IDomFacade['getChildNodes']>[0]

/**
 * From this many children on, the list of a parent's children is kept. Below it copying is cheap,
 * and a large document has too many small parents to keep a list for each.
 */
const MANY_CHILDREN = 64

const ELEMENT = 1
const ATTRIBUTE = 2
const TEXT = 3
const CDATA_SECTION = 4

// "type-1" for elements and so on, by node type. A CDATA section counts as text.
const TYPE_BUCKETS: (string | undefined)[] = []
for (let type = 1; type <= 11; type++) TYPE_BUCKETS[type] = `type-${type === CDATA_SECTION ? TEXT : type}`

/**
 * Whether a node belongs to a bucket. The engine's getBucketsForNode lists the buckets of a
 * node: its type, for elements and attributes also "type-1-or-type-2" and "name-" with the local
 * name. This says the same for one bucket without building the list.
 */
export function inBucket(node: Node, bucket: Bucket): boolean {
	const type = node.nodeType
	if (bucket === TYPE_BUCKETS[type]) return true
	if (type !== ELEMENT && type !== ATTRIBUTE) return false
	if (bucket === 'type-1-or-type-2') return true
	const local = (node as Element | Attr).localName
	return !!local && bucket.length === local.length + 5 && bucket.startsWith('name-') && bucket.endsWith(local)
}

interface Kept {
	all: EngineNode[]
	byBucket: Map<Bucket, EngineNode[]>
}

/**
 * A reader for one check of one document. It must not outlive the check: it does not notice when
 * the document changes.
 */
export function createDomFacade(): IDomFacade {
	const base = engine.domFacade
	const kept = new Map<EngineNode, Kept>()

	// The lists are handed out more than once, so nobody may change them. Frozen, an attempt
	// raises an error instead of spoiling later answers.
	const frozen = (list: EngineNode[]): EngineNode[] => Object.freeze(list) as EngineNode[]

	const fits = (node: Node | null, bucket: Bucket | null | undefined): boolean =>
		node !== null && (bucket === null || bucket === undefined || inBucket(node, bucket))

	// the engine's nodes are the document's nodes, described by a type of its own
	const dom = (node: EngineNode): Node => node as unknown as Node
	const own = (node: Node | null): EngineNode | null => node as unknown as EngineNode | null

	return {
		getAllAttributes: (node, bucket) => base.getAllAttributes(node, bucket),
		getAttribute: (node, name) => base.getAttribute(node, name),
		getData: (node) => base.getData(node),

		getFirstChild(node, bucket) {
			let child = dom(node).firstChild
			while (child && !fits(child, bucket)) child = child.nextSibling
			return own(child)
		},
		getLastChild(node, bucket) {
			let child = dom(node).lastChild
			while (child && !fits(child, bucket)) child = child.previousSibling
			return own(child)
		},
		getNextSibling(node, bucket) {
			let sibling = dom(node).nextSibling
			while (sibling && !fits(sibling, bucket)) sibling = sibling.nextSibling
			return own(sibling)
		},
		getPreviousSibling(node, bucket) {
			let sibling = dom(node).previousSibling
			while (sibling && !fits(sibling, bucket)) sibling = sibling.previousSibling
			return own(sibling)
		},
		getParentNode(node, bucket) {
			const parent = dom(node).nodeType === ATTRIBUTE ? (dom(node) as Attr).ownerElement : dom(node).parentNode
			return fits(parent, bucket) ? own(parent) : null
		},

		getChildNodes(node, bucket = null) {
			let entry = kept.get(node)
			if (!entry) {
				const children = dom(node).childNodes
				if (!children || children.length < MANY_CHILDREN) {
					const few: EngineNode[] = []
					for (let child = dom(node).firstChild; child; child = child.nextSibling) {
						if (fits(child, bucket)) few.push(own(child)!)
					}
					return few
				}
				entry = { all: frozen(base.getChildNodes(node, null)), byBucket: new Map() }
				kept.set(node, entry)
			}
			if (bucket === null) return entry.all
			let matching = entry.byBucket.get(bucket)
			if (!matching) {
				matching = frozen(entry.all.filter((child) => inBucket(dom(child), bucket)))
				entry.byBucket.set(bucket, matching)
			}
			return matching
		},
	}
}
