# einvoiceview

A viewer for electronic invoices and other structured business documents. You drop a PDF or an XML
file and see the data that is embedded in it. The file is processed in your browser and is not
uploaded.

It is meant for people who received an XRechnung, a ZUGFeRD or Factur-X invoice, or a UBL document
such as an order, and want to read what is in it.

## Status

Early test version, published for testing at <https://graealex.github.io/einvoiceview/>.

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
- shows any XML document as an outline of labelled values and as formatted XML

What comes next is checking documents against the rules of EN 16931, XRechnung and Peppol.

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
collections of sample documents.

`npm run compare -- <folder>` checks the two invoice readers against each other on a collection
that holds the same invoices in UBL and in CII, such as the XRechnung test suite.

In Visual Studio, open `einvoiceview.slnx`. Build runs the type check, Start runs the development
server.

Documents from real business partners do not belong in this repository. The tests build their
samples themselves, with invented parties.

## License

einvoiceview is free software by Alexander Gräf, Copyright (C) 2026, released under the GNU General
Public License version 3 or later. See [LICENSE.md](LICENSE.md).
