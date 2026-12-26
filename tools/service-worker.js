// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The service worker of einvoiceview. The build copies this file to the site's root as
// service-worker.js and fills in the policy (tools/site-policy.ts).
//
// GitHub Pages cannot send response headers of the site's choosing. This worker stands in: every
// file of the site reaches the page through it, fetched as the page asked for it and handed on
// with the security headers added. It keeps nothing, no cache and no state.
//
// A browser knows an installed worker by this file's address: under another name the old worker
// would stay in charge for every visitor who has it. The name stays.

const CONTENT_SECURITY_POLICY = __CONTENT_SECURITY_POLICY__;

// A new version takes over at once, from the version before it and for the pages already open:
// it holds nothing a page could be in the middle of.
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', event => {
	const request = event.request;
	// another site's file is the browser's business, as without this worker
	if (new URL(request.url).origin !== self.location.origin) { return; }
	// a request for what the cache holds and nothing else (the developer tools make such) is
	// refused when it is fetched from a worker in any mode but same-origin: left to the browser too
	if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') { return; }
	event.respondWith(withHeaders(request));
});

// the server's answer to a request with the headers added, its body passed through as it arrives
async function withHeaders(request) {
	const response = await fetch(request);
	// A redirect the browser is to follow itself (a page's address without its last slash)
	// arrives without a status and cannot be made anew: handed on as it is.
	if (response.status === 0) { return response; }
	const headers = new Headers(response.headers);
	headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
	headers.set('X-Content-Type-Options', 'nosniff');
	headers.set('Referrer-Policy', 'no-referrer');
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
