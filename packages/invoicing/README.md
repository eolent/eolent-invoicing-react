# @eolent/invoicing

The screens of the Invoicing module: sellers with their number series and bank accounts, tax rates, units, products, customer groups, price lists, the invoicing settings of a customer (with payment term and credit limit) the sales invoices and their credit notes, with discounts, instalments and the unpaid and overdue views. It is a frontend module for the Eolent shell: routes, menu entries, the permissions of the backend manifest, and texts in English and Czech.

An add-on module of [Eolent](https://github.com/eolent/eolent), the open-source modular framework for multi-tenant business applications (hub ADR 0013). It is released from its own repository, together with the .NET module of the same name ([eolent-invoicing-dotnet](https://github.com/eolent/eolent-invoicing-dotnet)) and with the same version. It is built on the kit (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui`), which it takes as peer dependencies at the same minor version: `0.2.x` of this package works with a `0.2` kit and a `0.2` backend.

```bash
npm install @eolent/invoicing
```

The backend needs the Invoicing module and the Parties module it depends on (`Eolent.Invoicing` and `Eolent.Parties` on nuget.org).

```tsx
import {
  createInvoicingClient,
  InvoicingClientProvider,
  invoicingMessages,
  invoicingModule,
} from "@eolent/invoicing";

const invoicingClient = createInvoicingClient({
  baseUrl: "https://api.example.com",
  getToken: () => session.getToken(),
}); // the options of createClient of @eolent/api-client
registry.register(invoicingModule());
catalog.register("invoicing", { ...invoicingMessages, ...invoicingLanguages });
// <InvoicingClientProvider client={invoicingClient}> around the shell
```

## The invoice screens

The rules are those of the hub's PRD (`docs/prd/invoicing.md`); the screens show what the backend computes.

- **The list** (`/invoices`) shows the due date, the payment state and what is outstanding, filters by payment state and due date, and sorts by the due date. Its views **Unpaid** and **Overdue** send the person's own local day as `asOf`, say how many confirmed invoices have no payment state, and, when none has one, say that payments are not recorded in the application instead of "nothing is overdue".
- **A draft** is one form with one **Save** (Ctrl+Enter, Cmd+Enter) that sends the header and all lines in one request. The lines are the kit's table of lines, with its keys (Enter: one line down, a new one after the last; Escape: the field as it was), and a removed line can be brought back until the save. The totals under the lines are the backend's preview of what is typed, marked while they are out of date; a refusal shows at its field and line. Input that is not saved cannot be confirmed, and leaving it asks first.
- **A draft** takes a discount per line and one on the whole invoice; the totals show the backend's subtotal and discounts. Its **instalments** are edited and saved as a whole (2 to 60 dates and amounts, an empty list removes them), with what is still missing to the total and a split into monthly amounts. A **warning** (never a block) says when the customer would be above the credit limit.
- A draft **created from another module** says where it came from. A line with a price agreed there is marked; its currency cannot be changed, and removing the line asks first.
- **A confirmed invoice** shows its instalments, what is outstanding, due and credited, and the next due date.
- **Credit notes** (`/credit-notes`, menu entry for `Invoicing.CreditNotes.Read`) are made from a confirmed invoice with a total above zero: everything that remains, or chosen lines (with a quantity) and amounts without VAT at a rate of the invoice. A draft can be changed (the lines as a whole), confirmed once it has a reason, or deleted; a confirmed one has a print link. The invoice lists its credit notes and shows what was credited. The seller needs a **number series for credit notes**, added on the sellers screen.
- **Customer settings** include the payment term and the credit limit with its currency.

The two places where a screen does arithmetic on money are the hint of what is missing to the total and the split into instalments; both work in whole hundredths (`bigint`), never in floating point.

## How it appears in an application

The module does not render a page of its own. An Eolent application's web project (the one `eolent web add` writes from the kit's template) draws one shell, `Shell` of `@eolent/shell`: the header, the menu, and the page of the current address. A frontend module hands the shell a description of its screens, and the shell shows them inside its layout, next to the screens of the application and of the other modules.

1. **The backend has the module.** The application's host references `Eolent.Invoicing` and `Eolent.Parties`, which it depends on from nuget.org and adds the module, so the API serves its operations and its permissions exist.
2. **Install the package** in the web project: `npm install @eolent/invoicing` (the kit is already there).
3. **Register it** in `src/modules/index.ts`, where the template keeps the application's `registry` and `catalog`: `registry.register(invoicingModule())` and `catalog.register("invoicing", { ...invoicingMessages, ...invoicingLanguages })`.
4. **Give it its client** in `src/App.tsx`: wrap the `<Shell>` (next to the template's `TenantsClientProvider` and the others) in `<InvoicingClientProvider client={createInvoicingClient(options)}>`, with the same options (`baseUrl`, `getToken`) as the application's own client. Invoicing's screens reach the Parties operations they need (the company search) through their own client; for the Parties screens themselves, add `@eolent/parties` the same way.

What happens then:

- `invoicingModule()` gives the registry the invoices, credit notes, sellers, tax rates, units, products, customer groups, price lists and customer settings pages (`/invoices`, `/invoices/:id`, `/credit-notes`, `/sellers`, ...), its menu entries, in the `sales` group, and the searches of the "Go to" palette. Each route and menu entry names a permission of the backend manifest, for example `Invoicing.Invoices.Read`.
- The shell matches the address against the registered routes and renders the route's component in its layout. It shows only the menu entries whose permission the signed-in person holds (their access, `GET /api/v1/me/access`), and a route they may not open shows the shell's "no access" notice instead.
- The screens call the API through the client of the provider, with the person's token, so the backend applies the tenant and the permissions; the screen hides what the person may not do, the backend refuses it.
- The texts come from the catalog in the person's culture (English and Czech are in `invoicingMessages`, ten more languages load lazily from `invoicingLanguages`).

The kit's ERP sample (`apps/erp-sample` in [eolent-react](https://github.com/eolent/eolent-react)) wires Parties and Invoicing exactly this way.

## API

### `@eolent/invoicing`

- `createInvoicingClient` (function): Creates the client of a backend with the Invoicing and Parties modules; the options are those of `createClient` of `@eolent/api-client`.
- `InvoicingClient` (type): The client of a backend with the Invoicing and Parties modules: typed from `openapi/invoicing.v1.json`, the golden description of eolent-invoicing-dotnet at the same version (Invoicing, and Parties, whose companies the screens search).
- `InvoicingComponents` (type): The schemas of that description (`components` of openapi-typescript).
- `InvoicingFilterableProperties` (type): The properties each list operation can be filtered by (`x-eolent-filterable`).
- `InvoicingSortableProperties` (type): The properties each list operation can be sorted by (`x-eolent-sortable`); they type the client's `sort` option.
- `InvoicingOperations` (type): The operations of that description (`operations` of openapi-typescript).
- `InvoicingPaths` (type): The paths of that description (`paths` of openapi-typescript).
- `InvoicingClientProvider` (function): Gives the screens of the module the client of the backend (`createInvoicingClient`).
- `MissingClientError` (class): Thrown when a screen of the module is used without its client: a wiring mistake, never "no data".
- `useClient` (function): The client of the nearest provider.
- `CustomerGroupsPage` (function): The customer groups, which price lists are made for.
- `PriceListsPage` (function): The price lists of the customer groups, with the prices of the products in each.
- `ProductsPage` (function): The products and services that go on invoice lines.
- `TaxRatesPage` (function): The tax rates of VAT.
- `UnitsPage` (function): The units of measure (piece, hour, ...).
- `InvoicesPage` (function): The sales invoices: a list that is searched, filtered and sorted (the state and the seller in the headers of a `DataGrid`, kept in the address), a new draft, and the editor of the selected invoice (a draft with lines and totals from the backend, confirm, duplicate, print link).
- `useMoney` (function): An amount in the currency of the invoice, written for the reader's culture; the amount itself comes from the backend and is never computed here.
- `invoicingLanguages` (value): The other languages of the Invoicing screens, one lazy file each (German, Spanish, French, Italian, Brazilian Portuguese, Polish, Dutch, Slovak, Japanese, Simplified Chinese; machine drafts, unreviewed): register with `catalog.register("invoicing", { ...invoicingMessages, ...invoicingLanguages })` and the catalog loads a language when the person chooses it. Needs `@eolent/shell` 0.2.0-alpha.16 or later.
- `invoicingMessages` (value): The texts of the Invoicing screens, by culture; every key starts with `invoicing.` (register them with `createMessageCatalog().register("invoicing", { ...invoicingMessages, ...invoicingLanguages })`).
- `invoicingModule` (function): The frontend module of Invoicing: a route and a menu entry per screen, with the permissions of the backend manifest (`Invoicing.*`). Register it with `registry.register(invoicingModule())`, give the shell an `InvoicingClientProvider`, and register `invoicingMessages` in the message catalog.
- `CreditNotesPage` (function): The credit notes: the list, and the selected one (a draft to change, confirm or delete; a confirmed one to read and print). A new one is made from its confirmed invoice.
- `CustomerSettingsPage` (function): The invoicing settings of a customer: the customer group that picks its price list, the e-mail the invoices go to, the payment term and the credit limit (a warning, never a refusal). A customer is a Parties company chosen from the list.
- `SellersPage` (function): The selling organisations of the tenant: the list, a new seller (a Parties company with the defaults of its invoices), and for the selected one its defaults, bank accounts and number series.
- `numberExample` (function): An example of a document number, to show what a format makes: `{yyyy}` is the year of the example date and `{counter:0000}` is the counter written with at least that many digits. It is only an illustration for the person who types the format; the backend takes the real number when an invoice is confirmed.
- `CreditNoteResponse` (type): A credit note as the API shows it (`GET /api/v1/credit-notes/{creditNoteId}`): a draft or a confirmed one, with its lines and VAT rows; its amounts are signed differences.
- `CustomerGroupResponse` (type): A customer group as the API shows it.
- `InvoicePreviewResponse` (type): The totals of an invoice as its lines are now, computed by the backend and saved nowhere.
- `InvoiceResponse` (type): An invoice as the API shows it (`GET /api/v1/invoices/{invoiceId}`): a draft or a confirmed invoice with its lines, VAT rows and totals.
- `PriceListResponse` (type): A price list as the API shows it.
- `ProductResponse` (type): A product as the API shows it.
- `SellerResponse` (type): A seller as the API shows it, with its bank accounts and series.
- `TaxRateResponse` (type): A tax rate as the API shows it.
- `UnitResponse` (type): A unit as the API shows it.

Source and documentation: https://github.com/eolent/eolent-invoicing-react. Licence: Apache-2.0.
