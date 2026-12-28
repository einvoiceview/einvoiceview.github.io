// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The UBL 2.3 schema files for order change, order cancellation and order response, as text. They travel inside the site's
// own scripts, because the page may not fetch anything.

const files = import.meta.glob<string>('../../rules/schemas/ubl-2.3/**/*.xsd', { eager: true, query: '?raw', import: 'default' })

const PREFIX = '../../rules/schemas/ubl-2.3/'

export default Object.fromEntries(Object.entries(files).map(([path, text]) => [path.slice(PREFIX.length), text]))
