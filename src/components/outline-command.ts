// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

import type { InjectionKey, Ref } from 'vue'

/** "Expand all" or "collapse all", handed down from the outline to every item in it. */
export interface OutlineCommand {
	open: boolean
	/** Counts up, so that the same command given twice is still noticed. */
	serial: number
}

export const outlineCommandKey: InjectionKey<Ref<OutlineCommand | null>> = Symbol('outlineCommand')
