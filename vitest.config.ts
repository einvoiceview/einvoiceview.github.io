// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import { defineConfig } from 'vitest/config'

// The unit tests cover the core modules, which have no user interface. They run in plain Node.
export default defineConfig({
	test: {
		include: ['tests/**/*.test.ts'],
		setupFiles: ['tests/setup.ts'],
	},
})
