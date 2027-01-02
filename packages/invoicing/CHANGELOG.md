# @eolent/invoicing

## Unreleased

Needs the backend `Eolent.Invoicing` with the same rules (discounts, instalments, customer terms, unpaid and overdue lists, sources).

### Added

- The invoice list shows the due date, payment state and outstanding amount, filters by payment state and due date, sorts by the due date, and has **Unpaid** and **Overdue** views as of the person's own day.
- A draft takes a discount per line and on the whole invoice; instalments are edited as a whole, with a hint of what is missing to the total and a split into monthly amounts. A confirmed invoice shows them, the amount due and the next due date, and what was credited.
- Customer settings have a payment term and a credit limit with its currency; a draft warns when the customer would be above the limit.
- Credit notes: a list and a record (`CreditNotesPage`, `/credit-notes`), made from a confirmed invoice (everything that remains, lines, or amounts at a rate), edited, confirmed, printed and deleted; an invoice lists its credit notes and shows the credited total; a number series can be added for credit notes.
- An invoice created from another module says so; a price agreed there is marked, and the currency of such a draft cannot be changed.
- The credit notes of an invoice say when there are more than the 100 shown.

### Fixed

- The "Created" column of the invoice list offers only the newest first, the order the backend accepts, and the list is sorted by one column at a time.
- The hint of a price from a price list says that the price applies and a typed one is replaced (PRD P4).
- The payment method of an invoice and of a seller is chosen from the ten methods of the PRD (I13). New message keys `invoicing.paymentMethod.cashOnDelivery`, `.voucher`, `.cheque`, `.virtualAsset`, `.offset` and `.other`.
- Undoing the removal of a line with a typed total sends the total again.

### Changed

- A draft invoice is edited in one form with one **Save** (Ctrl+Enter, Cmd+Enter) that sends the header and all lines in one request (PRD I16). The lines are the kit's `LinesTable`, with its keys; the totals under them are the backend's preview of what is typed (PRD I17), and errors stand at their field and line. Saving and cancelling single lines, and the toast that adds a removed line again, are gone. A draft with input that is not saved cannot be confirmed, and leaving it asks first.
- Needs the kit release that has `LinesTable`, and a backend with `POST /api/v1/invoices/actions/preview` and `lines` in the change of an invoice.
- Message keys `invoicing.lines.add`, `removed`, `undo`, `restored` and `edit` are removed; `invoicing.actions.saveFirst` and `invoicing.field.discountAmount` are new.

## 0.2.0-alpha.20

**Upgrade from `0.2.0-alpha.19`:** raise `@eolent/invoicing` to `0.2.0-alpha.20`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.20`. The package is built and tested against the kit `0.2.0-alpha.20` (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024); the peer ranges are unchanged.

- Released with every kit release at the kit's version; no change to the screens or the exports in this release.
- Nothing has been merged to the main branch since `0.2.0-alpha.19` apart from this release.
- The lock file follows the kit's `0.2.0-alpha.20`; no other package in it changed.

## 0.2.0-alpha.19

**Upgrade from `0.2.0-alpha.18`:** raise `@eolent/invoicing` to `0.2.0-alpha.19`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.19`. The package is built and tested against the kit `0.2.0-alpha.19` (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024); the peer ranges are unchanged.

- Released with every kit release at the kit's version; no change to the screens or the exports in this release.
- Already merged to the main branch since `0.2.0-alpha.18` and so part of this release: the development dependency `jsdom` was raised from 29.1.1 to 31.3.0 (#38, tests only); the published package is not affected.
- The lock file follows the kit's `0.2.0-alpha.19`; no other package in it changed.

## 0.2.0-alpha.18

**Upgrade from `0.2.0-alpha.17`:** raise `@eolent/invoicing` to `0.2.0-alpha.18`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.18`. The package is built and tested against the kit `0.2.0-alpha.18` (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024); the peer ranges are as listed under Changed below.

### Added

- The screens in German, Spanish, French, Italian, Brazilian Portuguese, Polish, Dutch, Slovak, Japanese and Simplified Chinese: lazy files exported as `invoicingLanguages`, machine drafts that are unreviewed. Register `{ ...invoicingMessages, ...invoicingLanguages }` and the catalog loads a language when the person chooses it.

### Changed

- **Breaking:** the peer range of `@eolent/shell` is now `>=0.2.0-alpha.16 <0.3.0`: the first release with the language picker and lazy languages. **Breaking for applications on the kit `0.2.0-alpha.6` to `0.2.0-alpha.15`:** raise the kit to `0.2.0-alpha.16` or later first (this version needs it to install).

### Other changes

- Release workflow: an alpha goes to the npm dist-tag `latest` while no stable version of the package exists, as the kit's workflow does (a placeholder such as `0.0.0-reserve.0` is not stable).

## 0.2.0-alpha.17

**Upgrade from `0.2.0-alpha.15`:** raise `@eolent/invoicing` to `0.2.0-alpha.17`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.17`. The kit range is unchanged (`>=0.2.0-alpha.6 <0.3.0`), so nothing else has to change; the kit to install with it is `0.2.0-alpha.17` (the version it is built and tested against). `@eolent/parties` is not a dependency of this package: the application adds it, and `0.2.0-alpha.17` is the Parties release of the same version.

`0.2.0-alpha.16` was never released for this package: the previous version on npm is `0.2.0-alpha.15`.

### Changed

- **Built and tested against the kit `0.2.0-alpha.17`** (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024). The screens are unchanged.

## 0.2.0-alpha.15

**Upgrade from `0.2.0-alpha.14`:** raise `@eolent/invoicing` to `0.2.0-alpha.15`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.15`. The kit range is unchanged (`>=0.2.0-alpha.6 <0.3.0`), so nothing else has to change; the kit to install with it is `0.2.0-alpha.15` (the version it is built and tested against). `@eolent/parties` is not a dependency of this package: the application adds it, and `0.2.0-alpha.15` is the Parties release of the same version.

### Changed

- **Built and tested against the kit `0.2.0-alpha.15`** (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024). The screens are unchanged.

## 0.2.0-alpha.14

**Upgrade from `0.2.0-alpha.13`:** raise `@eolent/invoicing` to `0.2.0-alpha.14`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.14`. The kit range is unchanged (`>=0.2.0-alpha.6 <0.3.0`), so nothing else has to change; the kit to install with it is `0.2.0-alpha.14` (the version it is built and tested against). `@eolent/parties` is not a dependency of this package: the application adds it, and `0.2.0-alpha.14` is the Parties release of the same version.

### Changed

- **Built and tested against the kit `0.2.0-alpha.14`** (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024). The screens are unchanged.

## 0.2.0-alpha.13

**Upgrade from `0.2.0-alpha.8`:** raise `@eolent/invoicing` to `0.2.0-alpha.13`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.13`. The kit range is unchanged (`>=0.2.0-alpha.6 <0.3.0`), so nothing else has to change; the kit to install with it is `0.2.0-alpha.13` (the version it is built and tested against). `@eolent/parties` is not a dependency of this package: the application adds it, and `0.2.0-alpha.13` is the Parties release of the same version.

`0.2.0-alpha.9` to `0.2.0-alpha.12` were never released for this package (the previous version on npm is `0.2.0-alpha.8`; there was no npm `0.2.0-alpha.9`), and the .NET module skipped alpha.10 to alpha.12 as well.

### Changed

- **Built and tested against the kit `0.2.0-alpha.13`** (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024). The screens are unchanged.

## 0.2.0-alpha.8

**Upgrade from `0.2.0-alpha.7`:** raise `@eolent/invoicing` to `0.2.0-alpha.8`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.8`. The kit range is unchanged (`>=0.2.0-alpha.6 <0.3.0`), so nothing else has to change; the kit to install with it is `0.2.0-alpha.8` (the version it is built and tested against). `@eolent/parties` is not a dependency of this package: the application adds it, and `0.2.0-alpha.8` is the Parties release of the same version.

### Added

- The payment method of an invoice is shown, and edited on a draft, with the "paid when confirmed" flag (`invoicing.field.paidAtConfirmation`); the default payment method of a seller is edited with its other defaults. The payment state another module sets (unpaid, partly paid, paid, with the paid amount) shows in the totals of a confirmed invoice. New message keys `invoicing.field.paymentMethod`, `invoicing.field.defaultPaymentMethod`, `invoicing.field.paymentState`, `invoicing.paymentMethod.*` and `invoicing.paymentState.*`. Use it with the backend of the same change (`Eolent.Invoicing` `0.2.0-alpha.8`).

### Changed

- **Built and tested against the kit `0.2.0-alpha.8`** (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024). The description the API types are generated from did not change.

## 0.2.0-alpha.7

**Upgrade from `0.2.0-alpha.6`:** raise `@eolent/invoicing` to `0.2.0-alpha.7`, and use it with the backend `Eolent.Invoicing` `0.2.0-alpha.7`. The kit range is unchanged (`>=0.2.0-alpha.6 <0.3.0`). The filter links of the invoices list change (below).

### Breaking changes

- **Old filter links stop filtering.** The invoices list is a `DataGrid` (the kit's plan G1d): the state and the seller are filters in the headers of their columns and are in the address as the API names them (`?filter[status]=draft&filter[sellerId]=…`), not `?status=` and `?seller=`. The search and the range of issue dates stay above the list (`?q=`, `?from=`, `?to=`). The message keys `invoicing.invoices.anyStatus` and `invoicing.invoices.anySeller` are removed.

### Added

- A "Created" column that sorts the invoices list (`?sort=-createdAt`), and a columns menu. New texts `invoicing.grid.*` and `invoicing.field.createdAt`.

### Changed

- **Built and tested against the kit `0.2.0-alpha.7`** (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), one version for all of Eolent (hub ADR 0024). The description the API types are generated from did not change.

## 0.2.0-alpha.6

**The version jumps from `0.2.0-alpha.2` to `0.2.0-alpha.6`:** from this release on, the whole of Eolent has one version (hub ADR 0024), so this module takes the version of the kit it is released with. Versions `0.2.0-alpha.3` to `0.2.0-alpha.5` of this package were never tagged or published (npm has `0.2.0-alpha.1` and `0.2.0-alpha.2` before this one).

The catch-up with the kit's frozen copy of the package (eolent-react's `packages/invoicing`, frozen at its `0.2.0-alpha.6`): every change the copy got since this repository was split from it is here, and `src/` now differs from that copy only by the package's own client.

**Upgrade:** install the kit at `0.2.0-alpha.6` (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`); the screens need the `@eolent/ui` contract.

### Breaking changes

- **The kit range is `>=0.2.0-alpha.6 <0.3.0`** (was `>=0.2.0-alpha.1`).

### Added

- `InvoicingSortableProperties`: the properties each list can be sorted by (`x-eolent-sortable` of the description), generated next to the filterable ones; `InvoicingClient` types its `sort` option with them.

### Changed

- **The screens draw only with the parts of the `@eolent/ui` contract** (the kit's DS1h, eolent/eolent-react#133), so an application that swaps `@eolent/ui` for its own implementation of the contract gets on-brand Invoicing screens. Two moves of the kit's rounding table apply: the issue-date filters' label sits 2px closer to its field, and the entry row of a new invoice line stands in three equal columns (two rows) from 1024px wide instead of one row of six weighted columns from 1280px. Nothing else looks or behaves differently with the default kit.
- **The kit's lint rules hold here**: the React hooks and React Compiler rules, ESLint React, zero warnings, and a class, `style` attribute or styling import in `packages/invoicing/src` fails the lint.

## 0.2.0-alpha.2

**Upgrade from `0.2.0-alpha.1`:** raise `@eolent/invoicing` to `0.2.0-alpha.2`; the kit range is unchanged (`>=0.2.0-alpha.1 <0.3.0`). Use it with the backend `Eolent.Invoicing` `0.2.0-alpha.2`.

### Changed

- **The API types come from the description of eolent-invoicing-dotnet built on the kernel `0.2.0-alpha.2`.** The `application/json` body of each PATCH no longer lists required properties (14 bodies), because the server reads every PATCH content type as a JSON Merge Patch (the kernel change, [eolent-dotnet#186](https://github.com/eolent/eolent-dotnet/pull/186)): the `application/json` and `application/merge-patch+json` body types are now the same partial shape. It also lists the `410` of `invoicingPrintLinksOpen` (a used, expired or unknown print link) as a problem response, so `PrintLinksOpen` has a typed `410` in `InvoicingOperations`. No runtime code changed.

## 0.2.0-alpha.1

The first release from this repository: `@eolent/invoicing` leaves the kit's repository (eolent-react) and is an add-on module with a repository of its own, released together with the .NET module (eolent-invoicing-dotnet) and with the same version (hub ADR 0013). The history of the package came along (`git filter-repo`). The screens are unchanged since `0.1.0-alpha.1`.

### Breaking changes

- **The client is the package's own**: `createInvoicingClient` and `InvoicingClient` (with `InvoicingPaths`, `InvoicingComponents`, `InvoicingOperations`, `InvoicingFilterableProperties`), typed from `openapi/invoicing.v1.json`, the golden description of eolent-invoicing-dotnet (Invoicing, and Parties, whose companies the screens search), instead of `createErpClient` / `ErpClient` of `@eolent/api-client/erp`, which described the ERP sample host. `InvoicingClientProvider` takes an `InvoicingClient`. **Upgrade:** create the client with `createInvoicingClient(options)` (the same options as `createClient` of `@eolent/api-client`) and pass it to `InvoicingClientProvider`.
- **The kit is a peer dependency**: `@eolent/api-client`, `@eolent/core`, `@eolent/shell` and `@eolent/ui` at `>=0.2.0-alpha.1 <0.3.0`, so the application's single copy of the kit (and of its React contexts) is the one the screens use. **Upgrade:** the application installs the kit at `0.2.0-alpha.1` (an application generated by `eolent new --web` has it already).

## 0.1.0-alpha.2

### Patch Changes

- Version only, for the lockstep (private, not published from this repository).

## 0.1.0-alpha.1

### Minor Changes

- 2426fdd: A company or a person is chosen with one combobox. The pickers (`EntityPicker`, `CompanyPicker`, `PersonPicker`) were a search box above a select of the first matches; they are now one box that shows the chosen name, searches the backend while the user types, and lists the matches to choose from with the mouse or the arrow keys, Enter and Escape (Enter does not submit the form; what was typed and not chosen is dropped when the box loses focus). The props and the backend calls are the same.
- 8a55700: A "+ Create" button in the header: modules register `create` entries (`CreateDefinition`, `registry.creates(access)`), a choice goes to the list page with `?new=1`, and the page opens its create dialog (`useCreateRequest`). Company, person, invoice and product are offered.
- 0fc4d38: Fewer pointless choices and clearer actions. A new invoice selects the only seller, and a new line selects the only tax rate and keeps the rate of the last line (the seller is marked required). The Actions tab of a company or a person says what Deactivate (hides, deletes nothing, can be undone) and Erase (removes the personal data for good, asks for the name) do.
- 33495cf: The "Add a line" form of a draft invoice is one entry row on a wide window (product, description, quantity, unit price, VAT rate and the button), and after a line is added the focus returns to its first field, so lines are typed with Tab and Enter.
- cd52f32: The filters of a list are in the address. `useSearchState(defaults)` keeps the filters of a list page in the query string (`/invoices?status=draft&from=2026-01-01`): a filtered list can be linked, reloaded and left with Back, typing replaces the history entry, a filter at its default value is left out, and a record that opens keeps the filters. `Shell` takes an optional `search` and its `onNavigate` gets `{ replace }`; a host that gives neither keeps the filters as plain state. The companies, people, memberships and invoices lists use it and have a "Clear filters" button.
- ff743e0: `Fields` has two more field types, `checkbox` (the value is the text `"true"` or `"false"`) and `datetime` (a `datetime-local` input). The helpers that turn typed text into JSON values are exported from `@eolent/shell/forms`: `numberOrNull`, `integerOrNull` (moved from `@eolent/invoicing`, which now imports them) and the new `booleanOrNull`. Generated screens (`eolent entity add --ui`) use them.
- 9cf66ec: A line of a draft invoice is changed in its own row (description, quantity, price and VAT rate become fields; Enter saves, Escape cancels) instead of in a dialog. Only what changed is sent, with the invoice's version; a refusal for a changed invoice keeps what was typed.
- b34976b: Confirming an invoice and deleting a draft ask first. `ConfirmDialog` (ui) says what will happen with a confirm and a cancel button; the invoice editor uses it for "Confirm and take the number" (customer, number of lines, that the invoice gets the next number and becomes read only) and for "Delete the draft". A draft without lines says why it cannot be confirmed, and the action bar of the editor stays at the bottom of the card while the lines scroll.
- d114668: The totals of an invoice are a summary beside the lines on a wide window (sticky while the lines scroll) and below them on a narrow one: without VAT, the VAT of each rate with its base, the total and the due date.
- fc9bc28: The sales invoices screen: a filtered list, a new draft, the editor of a draft (header, lines with the price of the customer's list, the totals that the backend computes after every change), confirm, duplicate, delete, and the print link that opens the printable page in a new tab.
- 2ca183e: New package: the Invoicing master-data screens (sellers with bank accounts and number series, tax rates, units, products, customer groups, price lists with prices, the invoicing settings of a customer) as a frontend module for the shell, with English and Czech texts. `@eolent/shell/forms` gets the form fields, the create and patch bodies of a form and the stale-record notice that the screens of both modules share.
- 9ad8a1f: Countries, currencies and languages are chosen from a list. `FieldSpec.suggestions` shows a list that narrows while typing (a browser `datalist`) and `useIsoSuggestions()` gives the ISO 3166 countries, ISO 4217 currencies and ISO 639-1 languages named in the language of the user. The fields stay free text, so a value outside the list is still sent and the backend judges it. Used for the country and language of a company, address and person, the currency and print language of an invoice, the currencies of a seller and of a price list.
- baa3e16: A line of a draft invoice can be changed in place (description, quantity, price, VAT rate): a merge patch of only what changed with the invoice's version, a stale notice that keeps the typed values, and the totals read again from the backend.
- 21918d2: Lists say what to do and read better. `EmptyState` (ui) shows a sentence and the create button of the list when it has no records yet (companies, people, invoices, master data); with filters set the list says "Nothing to show" instead. `useDate` (shell) writes calendar dates for the reader's culture; the invoice list and the read-only invoice use it. The invoice list has visible labels on its date filters, a Due date column, a Seller column when the tenant has more than one seller, and a muted draft number; the read-only invoice leaves out an empty language and note.
- 10a69a1: The menu has sections. A menu entry may name a `group` (`sales`, `directory`, `catalog`, `settings`; any lowercase id): the shell lists the entries without a group first, then each group under its heading (`shell.group.<id>`, English in the shell's messages) in the order of its first entry. Parties and Invoicing put their entries in Sales (Invoices), Directory (Companies, People, Memberships), Catalogue (Products, Price lists, Customer groups, Units, Tax rates) and Settings (Sellers, Customer settings, Relationship names), with the daily work first.
- 29c4ca5: Numbers are typed more comfortably. `FieldSpec` gets `type: "decimal"` and `"integer"` (a numeric keyboard on a phone, right-aligned digits; the text is still sent for the backend to judge), used for quantity, unit price, VAT rate percent, conversion rate and payment terms. A line form with no product in the catalogue says where products are made and that a line can be typed without one.
- e177122: People and sellers open in the address like companies and invoices: `/people/:id` and `/sellers/:id`. The name in the list is a real link, the open row is marked, and a person or seller can be linked, reloaded and left with Back.
- 9628e35: An open record is in the address. Route paths may have parameters (`/invoices/:id`; `matchRoute` returns the route and the decoded values, `RouteMatch`), the shell gives a page its parameters (`useRouteParams`), and `useSelectedRecord` / `RecordLink` keep the record of a list page in the URL. The companies and invoices pages are also served at `/companies/:id` and `/invoices/:id`: the row is a real link, and a record can be linked, reloaded, opened in a new tab and left with Back. The menu entry of a list stays current while one of its records is open, and the document title follows it.
- f00a1b7: The "Go to" palette finds records: a module registers searches (`ModuleRegistration.search`, `SearchDefinition` with a `useSearch` hook; `registry.searches(access)`), and the palette runs them after two characters, with a short delay, and lists the results after the pages. Companies, people and invoices (by document number) are searched.
- 91297ed: What the user did is confirmed. The shell has toasts (`ToastProvider`, `useToast().notify`): a short message in a polite live region at the bottom of the window, closed after five seconds or with its button, at most three at a time; outside a shell they do nothing. `useChange().run` shows "Saved" after a change and "Created" after a create by itself, takes `success` for its own text or `null` for none, and a failure shows none (the page shows the problem). Confirming an invoice and deleting a draft say so ("Invoice confirmed", "Draft deleted"); asking for a print link says nothing.
- 530b642: Long forms use two columns. `Fields` takes `columns={2}` (two columns from the small breakpoint up; a textarea or a field marked `wide` takes the whole row); the detail forms of a company, person, seller and invoice, and the customer settings, use it, dialogs stay one column. The sentence of an action row (Deactivate, Erase) now describes its buttons for assistive technology.
- 68b3800: Removing an invoice line is quiet (a ghost button) and the toast offers Undo for ten seconds, which adds the line again; toasts can carry an action (`notify(message, tone, { label, run })`, `ChangeOptions.undo`).
- e41016d: Leave a form without losing it by accident, and a proper heading structure. `useUnsavedChanges(dirty)` tells the shell that a form holds input that is not saved: a move from the menu, the "Go to" palette or a record link asks "Leave without saving?", and closing the tab shows the browser's question. The edit forms of a company, person, seller and invoice header use it. `CardTitle` takes `as="h1" | "h2"`: the main card of every page is the page's `h1`, a record that opens under it an `h2`. The "Go to" button shows ⌘ K on Apple devices.

### Patch Changes

- 06521bf: Deactivating a company, person, seller, relationship name or catalog item, and removing a company address or a price, now ask first (ADR-0010-R2). `useAsk()` in the shell opens the question and runs the action only when it is confirmed; the texts are passed in by the caller.
- cc2e6cd: A searchable entity picker (`EntityPicker`, `useNamesById`) replaces the 200-item lookups: the memberships filters and form find companies and people by typing, and the list names its rows by reading each record, however many exist.
- 4a9541c: The menu of Invoicing has its entry for the invoices (the route existed, found by the end-to-end flow of the sales invoicing application).
- 4053db5: The buttons of a form in a dialog stay at the bottom of the dialog (`FormActions`) while a long form scrolls above them, so Create and Save are never below the fold. Used by the create and edit dialogs of companies, people, memberships, relationship names, sellers, invoices, master data and the line editor.
- 77d978a: The quantity and the tax rate of an invoice line are written with the decimal separator of the reader's culture (ADR-0010-R6), as the amounts already were.
- Updated dependencies [e9ac85a]
- Updated dependencies [308ecf3]
- Updated dependencies [0b2eb74]
- Updated dependencies [3808e18]
- Updated dependencies [268d018]
- Updated dependencies [8fe4adc]
- Updated dependencies [7c115ed]
- Updated dependencies [2426fdd]
- Updated dependencies [06521bf]
- Updated dependencies [722553c]
- Updated dependencies [dda45f8]
- Updated dependencies [1f5880f]
- Updated dependencies [8a55700]
- Updated dependencies [cc2e6cd]
- Updated dependencies [d9bbe03]
- Updated dependencies [cd52f32]
- Updated dependencies [4053db5]
- Updated dependencies [69b49f5]
- Updated dependencies [ff743e0]
- Updated dependencies [124817d]
- Updated dependencies [64bd24d]
- Updated dependencies [0f58ce4]
- Updated dependencies [198b5c2]
- Updated dependencies [b34976b]
- Updated dependencies [2ca183e]
- Updated dependencies [9ad8a1f]
- Updated dependencies [21918d2]
- Updated dependencies [10a69a1]
- Updated dependencies [29c4ca5]
- Updated dependencies [9628e35]
- Updated dependencies [f00a1b7]
- Updated dependencies [b306869]
- Updated dependencies [6a7e35a]
- Updated dependencies [40953cf]
- Updated dependencies [8eea117]
- Updated dependencies [c5db28e]
- Updated dependencies [91297ed]
- Updated dependencies [530b642]
- Updated dependencies [b55e159]
- Updated dependencies [68b3800]
- Updated dependencies [e41016d]
- Updated dependencies [ecf8f78]
  - @eolent/api-client@0.1.0-alpha.1
  - @eolent/ui@0.1.0-alpha.1
  - @eolent/shell@0.1.0-alpha.1
  - @eolent/core@0.1.0-alpha.1
