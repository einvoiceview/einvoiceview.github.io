// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Alexander Graef

// The document views' texts and formatting in the language of the page.

import type { InjectionKey, Ref } from 'vue'
import { locale } from '../i18n.ts'
import { createFormat } from './formatting.ts'
import { createPresenter } from './invoice-fields.ts'
import { invoiceTextsFor } from './invoice-texts.ts'
import { createCataloguePresenter, createDespatchPresenter } from './logistics-fields.ts'
import { createOrderPresenter } from './order-fields.ts'

export const invoiceTexts = invoiceTextsFor(locale)

// Dates and numbers follow German conventions on the German page and British ones on the English
// page: day before month in both, so that 03.04. is never read as March.
export const format = createFormat(locale === 'en' ? 'en-GB' : 'de-DE', invoiceTexts)

export const presenter = createPresenter(invoiceTexts, format)
export const orderPresenter = createOrderPresenter(invoiceTexts, format)
export const despatchPresenter = createDespatchPresenter(invoiceTexts, format)
export const cataloguePresenter = createCataloguePresenter(invoiceTexts, format)

/** Whether the numbers of the business terms (BT-1 and so on) are shown beside the field names. */
export const showTermsKey: InjectionKey<Ref<boolean>> = Symbol('showTerms')
