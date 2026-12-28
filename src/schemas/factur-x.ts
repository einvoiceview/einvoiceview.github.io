// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The schema files of the ZUGFeRD and Factur-X profiles, as text, by profile. They travel inside
// the site's own scripts, because the page may not fetch anything.

import type { FacturXId, SchemaFiles } from '../core/validation/index.ts'

const files = import.meta.glob<string>('../../rules/schemas/facturx-*/*.xsd', { eager: true, query: '?raw', import: 'default' })

const PREFIX = '../../rules/schemas/'

const byProfile: Partial<Record<string, SchemaFiles>> = {}
for (const [path, text] of Object.entries(files)) {
	const [profile = '', name = ''] = path.slice(PREFIX.length).split('/')
	;(byProfile[profile] ??= {})[name] = text
}

export default byProfile as Record<FacturXId, SchemaFiles>
