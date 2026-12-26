// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { createApp } from 'vue'
import App from './App.vue'
import { t } from './i18n.ts'
import './style.css'

const mount = document.getElementById('app')

if (window.top !== window.self) {
	// Inside a frame another page could lay its own surface over this one and steer what the
	// visitor drops where. From the second visit on the service worker's header forbids framing;
	// this covers the first.
	if (mount) mount.textContent = t.framed
} else if (mount) {
	createApp(App).mount(mount)

	// The built site gets its security headers from a service worker (tools/service-worker.js).
	// Each page says where the site's root is, because the worker lives there.
	if (import.meta.env.PROD && 'serviceWorker' in navigator) {
		const root = new URL(document.documentElement.dataset.root ?? './', document.baseURI)
		navigator.serviceWorker.register(new URL('service-worker.js', root)).catch(() => {
			// A private window can refuse the worker. The page works without it: the policy in
			// its <meta> tag still applies.
		})
	}
}
