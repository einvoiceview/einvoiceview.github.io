// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import process from 'node:process'
import { defineConfig, devices } from '@playwright/test'

// The browser tests run against the built site, because only the built site carries the
// Content-Security-Policy and the service worker. Without EIV_BASE_URL they build the site and
// serve it locally; with it they test a deployed copy, for example
//
//     EIV_BASE_URL=https://einvoiceview.github.io/ npm run test:e2e
const deployed = process.env.EIV_BASE_URL

export default defineConfig({
	testDir: './e2e',
	timeout: 30_000,
	forbidOnly: !!process.env.CI,
	reporter: 'list',
	use: {
		baseURL: deployed ?? 'http://localhost:4173/',
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: deployed
		? undefined
		: {
				command: 'npm run build && npm run preview -- --port 4173 --strictPort',
				// built as the published site is: told its address and open to search engines
				env: { EIV_SITE_URL: 'http://localhost:4173', EIV_INDEXABLE: 'true' },
				url: 'http://localhost:4173/',
				reuseExistingServer: false,
				timeout: 120_000,
			},
})
