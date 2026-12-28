// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The schema files of ZUGFeRD 1.0, as text. They travel inside the site's own scripts, because
// the page may not fetch anything.

const files = import.meta.glob<string>('../../rules/schemas/zugferd-1/*.xsd', { eager: true, query: '?raw', import: 'default' })

const PREFIX = '../../rules/schemas/zugferd-1/'

export default Object.fromEntries(Object.entries(files).map(([path, text]) => [path.slice(PREFIX.length), text]))
