<h1>
    <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/logo-dark.svg">
        <img src="public/logo-light.svg" alt="einvoiceview" width="330">
    </picture>
</h1>

A viewer for electronic invoices and other structured business documents. You drop a PDF or an XML
file and see the data that is embedded in it. The file is processed in your browser and is not
uploaded.

It is meant for people who received an XRechnung, a ZUGFeRD or Factur-X invoice, or a UBL document
such as an order, and want to read what is in it.

## Status

Published at <https://einvoiceview.github.io/>.

What it does today:

- lists every file embedded in a PDF, whatever the file is called, and lets you download each
- recognizes the document from its content: invoice, credit note, order and the other UBL document
  types, in the UN/CEFACT (CII, Order-X, ZUGFeRD 1) and UBL formats, with the profile it follows
  (XRechnung, ZUGFeRD and Factur-X profiles, Peppol BIS, EN 16931)
- shows an invoice or credit note as a document to read: parties, lines, totals, VAT, payment and
  attachments, the same for ZUGFeRD, Factur-X and XRechnung in either syntax. On request it shows
  the number of the EN 16931 business term beside each field
- shows an order the same way: the UBL order of Peppol BIS, as ERP systems embed it in their
  quotation and order PDFs, and Order-X
- shows the other documents of the Peppol order family as documents too: order change, order
  response, order agreement, order cancellation, despatch advice and catalogue
- checks an invoice against the XML schema of its syntax (UBL 2.1 or CII D16B) and then against
  the published rules of EN 16931 and, where the invoice claims it, of XRechnung 3.0. It lists
  what breaks the schema with the line, and the rules that are broken with the place in the
  document. For an XRechnung it shows a broken rule as an error, a warning or a note the way the
  validator of the KoSIT does, whose configuration sets these levels
- checks a ZUGFeRD 2 or Factur-X invoice against the schema and the rules of its profile: MINIMUM,
  BASIC WL, BASIC, EN 16931 or EXTENDED, in the version ZUGFeRD 2.6 and Factur-X 1.10. For BASIC and
  EN 16931 that comes on top of the rules of the standard
- checks a ZUGFeRD 1.0 invoice against its schema and rules
- checks the documents of Peppol BIS 3 against the schema and the rules of Peppol: invoices and
  credit notes (Peppol BIS Billing, on top of the rules of the standard), order, order response,
  order agreement, order change, order cancellation, despatch advice, catalogue and the responses
  to catalogue and invoice
- checks an Order-X order against the schema and the rules of its profile
- starts the check by itself when a file is opened and states the number of errors and warnings
  on the tab of the check, "Prüfung (2)"
- links the number of a broken rule to the page its publisher has for it, where there is one
  (OpenPeppol, for the rules of Peppol and for those of EN 16931), and the name of each rule set to
  its publisher's documentation
- recalculates every invoice itself, to the cent and apart from the rules: each line from quantity
  and price, the sums, the VAT of each rate and the totals. The rules of EN 16931 allow some of
  these a difference of just under one currency unit and have no rule for a single line
- recalculates orders the same way
- looks at what can be checked about a single detail of an invoice on its own: the check digits of
  IBAN and Leitweg-ID, the form of the VAT identification numbers of EU member states, and dates
  that contradict each other
- shows the cash discount an XRechnung codes into its payment terms in words, with the amount it
  comes to
- shows a QR code for an invoice that can be paid by SEPA credit transfer, in the form banking apps
  read (EPC069-12), made in the browser
- shows any XML document as an outline of labelled values and as formatted XML
- offers three invented sample invoices for a visitor without a file at hand: an XRechnung, a
  ZUGFeRD PDF and an invoice with errors

The rule files and the schemas are in [rules](rules), unchanged, each under the license or notice
of its publisher. The schema check is done by libxml2, compiled to WebAssembly
([libxml2-wasm](https://github.com/jameslan/libxml2-wasm)). The QR code is encoded by
[uqr](https://github.com/unjs/uqr).

The interface is in German (`/`) and English (`/en/`).

## Development

Node.js 24.15 or newer is needed.

    npm install
    npm run dev          # development server
    npm run check        # type check and unit tests
    npm run build        # production build in dist/
    npm run test:e2e     # browser tests against the production build

The browser tests need a one-time `npx playwright install chromium`.

`npm run survey -- <folder>` runs every PDF and XML file below a folder through the viewer's
reading and recognition code and prints what it made of them. It is for checking the code against
collections of sample documents. With `--check` it also checks every invoice against schema and
rules.

`npm run compare -- <folder>` checks the two invoice readers against each other on a collection
that holds the same invoices in UBL and in CII, such as the XRechnung test suite.

`npm run reference -- --en16931 <folder> --xrechnung <folder> --samples <folder> --facturx <folder>
--peppol <folder> --peppol-tests <folder> --orderx <folder> --zugferd1 <file>` checks the rule
evaluator against a reference. The viewer evaluates the published Schematron rules itself, with
the XPath engine [fontoxpath](https://github.com/FontoXML/fontoxpath). The reference is SaxonJS
running the stylesheets that the rule publishers compile from the same rules. Both go over the
unit tests of EN 16931 and of Peppol, whole sample documents and damaged copies of them, and have
to report the same rules as failed. SaxonJS is not open source and is not part of the site; it is a development
dependency for this one tool. The head of `tools/reference.ts` says where each of these comes
from; a rule set whose reference is not named is left out. Run it whenever the rule files, the evaluator or fontoxpath change.

`npm run rule-links` reads from OpenPeppol's documentation (docs.peppol.eu) which rules have a page
of their own and writes `src/core/validation/rule-links.data.ts`, so that the viewer links no rule
without a page. With `-- --check` it says whether that file is still what the site lists. Run it
when rule files are replaced.

In Visual Studio, open `einvoiceview.slnx`. Build runs the type check, Start runs the development
server.

Documents from real business partners do not belong in this repository. The tests build their
samples themselves, with invented parties.

## License

einvoiceview is free software by Alexander Gräf, Copyright (C) 2026, released under the GNU General
Public License version 3 or later. See [LICENSE.md](LICENSE.md).
