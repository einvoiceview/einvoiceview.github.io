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
// - What a search engine or a site that shows a link preview needs to know about a page: its
//   one address, its counterpart in the other language, title, description and an image. These
//   need the address the site is published at, which the build is told as EIV_SITE_URL. A build
//   that is not told leaves them out. With an address and EIV_INDEXABLE, the build also writes
//   sitemap.xml and robots.txt.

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

// The pages of the site: each German page with its English counterpart, as paths below the
// site's address. A page that is not listed here stops the build, so that none is forgotten.
const PAGES: { de: string; en: string }[] = [
	{ de: '', en: 'en/' },
	{ de: 'testdaten/', en: 'en/test-data/' },
	{ de: 'impressum/', en: 'en/legal-notice/' },
	{ de: 'datenschutz/', en: 'en/privacy/' },
]

// A page's title as the value of an attribute. It is HTML text already, so only the quote needs care.
const escapeAttribute = (text: string): string => text.replaceAll('"', '&quot;')

/**
 * The tags that tell a search engine which address a page has and which page is its
 * counterpart in the other language, and tell a site that shows a preview of a link what to show.
 *
 * @param path     the page's file below the root, such as "/en/index.html"
 * @param siteUrl  the address the site is published at, without a slash at its end
 */
function pageTags(html: string, path: string, siteUrl: string): string[] {
	const page = path.replace(/^\//, '').replace(/index\.html$/, '')
	const pair = PAGES.find((entry) => entry.de === page || entry.en === page)
	if (!pair) throw new Error(`the page ${path} is not in the list of pages in tools/site-policy.ts`)
	const address = (below: string): string => `${siteUrl}/${below}`
	const language = pair.de === page ? 'de' : 'en'
	const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? ''
	const description = /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? ''
	return [
		`<link rel="canonical" href="${address(page)}">`,
		`<link rel="alternate" hreflang="de" href="${address(pair.de)}">`,
		`<link rel="alternate" hreflang="en" href="${address(pair.en)}">`,
		`<link rel="alternate" hreflang="x-default" href="${address(pair.de)}">`,
		'<meta property="og:type" content="website">',
		'<meta property="og:site_name" content="einvoiceview">',
		`<meta property="og:url" content="${address(page)}">`,
		`<meta property="og:locale" content="${language === 'de' ? 'de_DE' : 'en_GB'}">`,
		`<meta property="og:title" content="${escapeAttribute(title)}">`,
		...(description ? [`<meta property="og:description" content="${description}">`] : []),
		`<meta property="og:image" content="${address('icon-512.png')}">`,
		'<meta property="og:image:width" content="512">',
		'<meta property="og:image:height" content="512">',
		'<meta name="twitter:card" content="summary">',
	]
}

/**
 * What a page says about itself in the form search engines read (schema.org as JSON-LD): the start
 * pages describe the viewer as a web application, and a page with a list of questions and
 * answers repeats them. The questions are read from the page, so they stand in one place only:
 * inside an element with the class "faq", each as a heading followed by one paragraph.
 */
function structuredData(html: string, path: string, siteUrl: string): string[] {
	const page = path.replace(/^\//, '').replace(/index\.html$/, '')
	const plain = (text: string): string => text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
	const items: object[] = []
	if (page === '' || page === 'en/') {
		items.push({
			'@context': 'https://schema.org',
			'@type': 'WebApplication',
			name: 'einvoiceview',
			url: `${siteUrl}/${page}`,
			description: /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? '',
			inLanguage: page === '' ? 'de' : 'en',
			applicationCategory: 'BusinessApplication',
			operatingSystem: 'Any',
			browserRequirements: 'Requires JavaScript',
			isAccessibleForFree: true,
			offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
			license: 'https://www.gnu.org/licenses/gpl-3.0.html',
		})
	}
	const faq = /<div class="faq">([\s\S]*?)<\/div>/.exec(html)?.[1]
	if (faq) {
		const questions = [...faq.matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p>/g)]
		if (questions.length === 0) throw new Error(`the questions on ${path} are not a heading followed by one paragraph each`)
		items.push({
			'@context': 'https://schema.org',
			'@type': 'FAQPage',
			mainEntity: questions.map(([, question = '', answer = '']) => ({
				'@type': 'Question',
				name: plain(question),
				acceptedAnswer: { '@type': 'Answer', text: plain(answer) },
			})),
		})
	}
	// "<" written as an escape, so that nothing in the data can end the element it stands in
	return items.map((item) => `<script type="application/ld+json">${JSON.stringify(item).replaceAll('<', '\\u003c')}</script>`)
}

/** The list of all pages for search engines, each with its counterpart in the other language. */
function sitemap(siteUrl: string): string {
	const entries = PAGES.flatMap((pair) =>
		[pair.de, pair.en].map((page) =>
			[
				'\t<url>',
				`\t\t<loc>${siteUrl}/${page}</loc>`,
				`\t\t<xhtml:link rel="alternate" hreflang="de" href="${siteUrl}/${pair.de}"/>`,
				`\t\t<xhtml:link rel="alternate" hreflang="en" href="${siteUrl}/${pair.en}"/>`,
				`\t\t<xhtml:link rel="alternate" hreflang="x-default" href="${siteUrl}/${pair.de}"/>`,
				'\t</url>',
			].join('\n'),
		),
	)
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
		...entries,
		'</urlset>',
		'',
	].join('\n')
}

export function sitePolicy(): Plugin {
	const repositoryUrl = process.env.EIV_REPOSITORY_URL || DEFAULT_REPOSITORY_URL
	const indexable = process.env.EIV_INDEXABLE === 'true'
	const siteUrl = (process.env.EIV_SITE_URL ?? '').replace(/\/+$/, '')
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
			handler(html, context) {
				const head = ['<meta charset="utf-8">']
				// The development server injects styles and talks to the page over a WebSocket,
				// which this policy forbids. It is for the built site.
				if (building) {
					head.push(`<meta http-equiv="Content-Security-Policy" content="${META_POLICY}">`)
				}
				if (!indexable) {
					head.push('<meta name="robots" content="noindex">')
				}
				if (building && siteUrl) {
					head.push(...pageTags(html, context.path, siteUrl), ...structuredData(html, context.path, siteUrl))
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
			if (siteUrl && indexable) {
				this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap(siteUrl) })
				this.emitFile({
					type: 'asset',
					fileName: 'robots.txt',
					source: `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
				})
			}
		},
	}
}
