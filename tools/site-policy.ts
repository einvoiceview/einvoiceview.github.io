// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// What the built site tells the browser about itself, kept in one place:
//
// - The Content-Security-Policy. The pages may load their own scripts, styles and images and
//   nothing else, and may open no connection at all: no fetch, no WebSocket, no form target.
//   GitHub Pages cannot send response headers, so the policy reaches the browser twice: as a
//   <meta> tag in every page, which covers the first visit, and as a real header that the
//   service worker adds from then on. Only the header can forbid framing.
// - Whether search engines may index the site. Off unless EIV_INDEXABLE is "true", so that a
//   test deployment stays out of search results.
// - Where the source code is, for the link in the footer.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import type { Plugin } from 'vite'

const SHARED_DIRECTIVES = [
	"default-src 'none'",
	// 'wasm-unsafe-eval' lets the page compile WebAssembly that its own scripts carry: the XML
	// schema check is libxml2 in that form. It does not allow eval, and no script from elsewhere.
	"script-src 'self' 'wasm-unsafe-eval'",
	"style-src 'self'",
	"img-src 'self'",
	// the file that names the site's icons for a phone's home screen (public/site.webmanifest)
	"manifest-src 'self'",
	"worker-src 'self'",
	"base-uri 'none'",
	"form-action 'none'",
]

// directives a browser ignores in a <meta> tag
const HEADER_ONLY_DIRECTIVES = ["frame-ancestors 'none'"]

export const META_POLICY = SHARED_DIRECTIVES.join('; ')
export const HEADER_POLICY = [...SHARED_DIRECTIVES, ...HEADER_ONLY_DIRECTIVES].join('; ')

const DEFAULT_REPOSITORY_URL = 'https://github.com/einvoiceview/einvoiceview.github.io'

export function sitePolicy(): Plugin {
	const repositoryUrl = process.env.EIV_REPOSITORY_URL || DEFAULT_REPOSITORY_URL
	const indexable = process.env.EIV_INDEXABLE === 'true'
	let building = false
	let root = process.cwd()

	return {
		name: 'einvoiceview-site-policy',

		configResolved(config) {
			building = config.command === 'build'
			root = config.root
		},

		transformIndexHtml: {
			order: 'pre',
			handler(html) {
				const head = ['<meta charset="utf-8">']
				// The development server injects styles and talks to the page over a WebSocket,
				// which this policy forbids. It is for the built site.
				if (building) {
					head.push(`<meta http-equiv="Content-Security-Policy" content="${META_POLICY}">`)
				}
				if (!indexable) {
					head.push('<meta name="robots" content="noindex">')
				}
				if (!html.includes(head[0]!)) {
					throw new Error('every page must start its head with <meta charset="utf-8">')
				}
				return html.replace(head[0]!, head.join('\n\t\t')).replaceAll('__REPOSITORY_URL__', repositoryUrl)
			},
		},

		generateBundle() {
			const template = readFileSync(join(root, 'tools/service-worker.js'), 'utf8')
			if (!template.includes('__CONTENT_SECURITY_POLICY__')) {
				throw new Error('tools/service-worker.js has lost its policy placeholder')
			}
			this.emitFile({
				type: 'asset',
				// A browser knows an installed worker by this address. It must never change.
				fileName: 'service-worker.js',
				source: template.replace('__CONTENT_SECURITY_POLICY__', JSON.stringify(HEADER_POLICY)),
			})
		},
	}
}
