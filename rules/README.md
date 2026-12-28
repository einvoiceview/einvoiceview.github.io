# Rule files

The validation rules that einvoiceview checks invoices against. They are published by the bodies
that maintain the specifications, as Schematron files. The files here are unchanged copies. The
viewer reads them as data and evaluates them itself (`src/core/validation`).

Each set keeps its own license, which is not the license of einvoiceview.

## en16931

The rules of the European standard EN 16931 for electronic invoices, for UBL and for CII.

- Source: <https://github.com/ConnectingEurope/eInvoicing-EN16931>, commit `07682d7` of 20.12.2026,
  files `ubl/schematron/preprocessed/EN16931-UBL-validation-preprocessed.sch` and
  `cii/schematron/preprocessed/EN16931-CII-validation-preprocessed.sch`
- Version: 1.3.17.1
- License: European Union Public Licence 1.2, see [en16931/LICENSE.txt](en16931/LICENSE.txt)

## xrechnung

The rules of the German standard XRechnung 3.0, for UBL and for CII. They include rules and helper
functions taken over from Peppol BIS Billing.

- Source: <https://github.com/itplr-kosit/xrechnung-schematron>, release `v2.6.0` of 02.09.2026,
  folder `schematron`
- Version: 2.6.0, for XRechnung 3.0.2
- License: Apache License 2.0, see [xrechnung/LICENSE](xrechnung/LICENSE)

## factur-x

The rules of ZUGFeRD 2 and Factur-X, the German and French name of one specification for invoices
in CII, usually embedded in a PDF. There is one rule file for each profile: MINIMUM, BASIC WL,
BASIC, EN 16931 and EXTENDED. Beside each stands the file with the code lists its rules look
values up in (`..._codedb.xml`). The files for BASIC, EN 16931 and EXTENDED repeat rules of
EN 16931 under the numbers the standard gives them.

- Source: the package "ZUGFeRD 2.6.0" of the Forum elektronische Rechnung Deutschland (FeRD),
  <https://www.ferd-net.de/standards/paket-downloads/index.html>, folder `Schema`. The files here
  were taken from the copy of that package in <https://github.com/phax/phive-rules>, commit
  `119795c` of 23.12.2026, file `phive-rules-zugferd/docs/2.6/ZUGFeRD_2.6.0_EN.zip`
- Version: Factur-X 1.10.0, which is ZUGFeRD 2.6.0, released 08.12.2026, in effect from 04.01.2027
- License: Apache License 2.0, see [factur-x/LICENSE](factur-x/LICENSE). The specification in the
  package (`0_FACTUR-X_1.10.0_EN.pdf`, page 4) says of itself and its appendices: "This document
  is copyright free, on an "AS IS" basis, subject to the above-mentioned limitations, and falls
  under Apache 2.0 license terms available at https://www.apache.org/licenses/LICENSE-2.0."

A ZUGFeRD or Factur-X invoice does not say which version of the specification it was made for. The
viewer measures every one against this version.

## kosit-validator-configuration

The scenario file of the configuration that the KoSIT publishes for its validator, for XRechnung.
It sorts a document into a scenario by its specification identifier (XRechnung in UBL or CII, the
extension, an invoice under the Clean Vehicles Directive, plain EN 16931) and gives single rules
another level there than their rule file does: an error becomes a warning or a note, a warning
becomes an error. The viewer shows the findings of an XRechnung with these levels and names the
level of the rule file beside them (`src/core/validation/levels.ts`).

- Source: <https://github.com/itplr-kosit/validator-configuration-xrechnung>, release `v2026-08-31`,
  file `scenarios.xml` from the archive `xrechnung-3.0.2-validator-configuration-2026-08-31.zip`
- Version: Validator Configuration XRechnung 3.0.2
- License: Apache License 2.0, see [kosit-validator-configuration/LICENSE](kosit-validator-configuration/LICENSE)
  and [kosit-validator-configuration/NOTICE](kosit-validator-configuration/NOTICE)

The file names the rule files it was built for: EN 16931 in version 1.3.16 and the XRechnung rules
in version 2.6.0. The EN 16931 rules here are newer (1.3.17.1). The levels go by the identifiers of
the rules, which the newer version keeps.

## schemas

The XML schemas an invoice is checked against before the rules. Both sets are taken from the
release `v2026-08-31` of <https://github.com/itplr-kosit/validator-configuration-xrechnung>, the
configuration of the official German validator, so that the viewer measures against the same
files.

- `schemas/ubl-2.1`: OASIS Universal Business Language 2.1, the files for invoice and credit note
  (two of `maindoc`, all of `common`). Published at <http://docs.oasis-open.org/ubl/os-UBL-2.1/>.
  Copyright OASIS Open 2013. The notice under which they may be copied is in
  [schemas/ubl-2.1/NOTICE.txt](schemas/ubl-2.1/NOTICE.txt), taken word for word from the
  specification.
- `schemas/cii-d16b`: UN/CEFACT Cross Industry Invoice, version 100.D16B with decoupled code
  lists. Copyright UN/CEFACT 2016. The notice under which they may be copied stands at the head of
  each file.

- `schemas/facturx-minimum`, `facturx-basicwl`, `facturx-basic`, `facturx-en16931` and
  `facturx-extended`: the schema of each profile of ZUGFeRD 2 and Factur-X, from the same package
  and under the same license as the rules in `factur-x` above. Each is the Cross Industry Invoice
  cut down to what the profile uses.

## Updating

Replace the files with the new release, change the versions in this file and in
`src/core/validation/rule-sets.ts` (rule sets, and `LEVEL_CONFIGURATION` for the validator
configuration, `FACTURX_VERSION` for ZUGFeRD and Factur-X, whose schema file names in
`src/core/validation/schema.ts` carry the version too), then run `npm run check` and
`npm run reference` (see the main README). A rule update can bring an expression or a helper function that the evaluator does not
handle yet; the reference run is what shows it.
