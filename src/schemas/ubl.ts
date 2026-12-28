// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The UBL 2.1 schema files for invoice, credit note and the documents around an order, as text. They travel inside the site's
// own scripts, because the page may not fetch anything.

const files = import.meta.glob<string>('../../rules/schemas/ubl-2.1/**/*.xsd', { eager: true, query: '?raw', import: 'default' })

const PREFIX = '../../rules/schemas/ubl-2.1/'

export default Object.fromEntries(Object.entries(files).map(([path, text]) => [path.slice(PREFIX.length), text]))
