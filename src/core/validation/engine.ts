// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The XPath engine that evaluates the rules: fontoxpath. It comes as an ES module for bundlers
// and as a CommonJS file for Node, where everything arrives as "default". Both end up here.

import * as loaded from 'fontoxpath'

const withDefault = loaded as typeof loaded & { default?: typeof loaded }

export const engine: typeof loaded = withDefault.default ?? loaded

/**
 * Rules are evaluated as XQuery: XPath 3.1 with what a rule set's helper functions need on top,
 * function declarations and module imports.
 */
export const LANGUAGE = engine.evaluateXPath.XQUERY_3_1_LANGUAGE
