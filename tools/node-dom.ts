// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The core modules parse XML with the browser's DOMParser. Under Node, for the unit tests and the
// tools, jsdom stands in for it, and for the XMLSerializer that the reference tool needs.

import { JSDOM } from 'jsdom'

export function installDomParser(): void {
	if (typeof globalThis.DOMParser === 'undefined') {
		const { window } = new JSDOM('')
		Object.assign(globalThis, { DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer })
	}
}
