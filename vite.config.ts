// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { sitePolicy } from './tools/site-policy.ts'

export default defineConfig({
	// Relative addresses throughout, so the same build runs at the root of a domain and in a
	// folder such as /einvoiceview/.
	base: './',
	plugins: [vue(), sitePolicy()],
	build: {
		target: 'es2022',
		// the polyfill fetches scripts by hand, which the site's own policy forbids
		modulePreload: { polyfill: false },
		rolldownOptions: {
			// one page per language, and the legal pages in both
			input: {
				de: 'index.html',
				en: 'en/index.html',
				impressum: 'impressum/index.html',
				datenschutz: 'datenschutz/index.html',
				legalNotice: 'en/legal-notice/index.html',
				privacy: 'en/privacy/index.html',
				testdaten: 'testdaten/index.html',
				testData: 'en/test-data/index.html',
			},
		},
	},
})
