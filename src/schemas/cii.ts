// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The schema files of the UN/CEFACT Cross Industry Invoice D16B, as text. They travel inside the
// site's own scripts, because the page may not fetch anything.

const files = import.meta.glob<string>('../../rules/schemas/cii-d16b/*.xsd', { eager: true, query: '?raw', import: 'default' })

const PREFIX = '../../rules/schemas/cii-d16b/'

export default Object.fromEntries(Object.entries(files).map(([path, text]) => [path.slice(PREFIX.length), text]))
