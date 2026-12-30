# eolent-invoicing-react

The React implementation of the **Invoicing** add-on module of [Eolent](https://github.com/eolent/eolent): the npm package [`@eolent/invoicing`](packages/invoicing/README.md), the screens of sellers with series and bank accounts, tax rates, the catalog (units, products, customer groups, price lists, customer settings), sales invoices and credit notes, as a frontend module for the Eolent shell.

It is an add-on, not part of the kit (hub ADR 0013): it is built on the kit's published packages (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui` from [eolent-react](https://github.com/eolent/eolent-react)), which it takes as peer dependencies, and it is released together with the .NET module, [eolent-invoicing-dotnet](https://github.com/eolent/eolent-invoicing-dotnet), with the same version. Its API types are generated from that repository's golden OpenAPI description, which has the Invoicing operations and those of Parties (the screens search its companies). The backend needs both modules.

| Version of `@eolent/invoicing` | Kit (`@eolent/*`)        | Backend (`Eolent.Invoicing`, with `Eolent.Parties`) |
| ------------------------------ | ------------------------ | --------------------------------------------------- |
| `0.2.0-alpha.20`               | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.20`                                    |
| `0.2.0-alpha.19`               | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.19`                                    |
| `0.2.0-alpha.18`               | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.18`                                    |
| `0.2.0-alpha.17`               | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.17`                                    |
| `0.2.0-alpha.15`               | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.15`                                    |
| `0.2.0-alpha.14`               | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.14`                                    |
| `0.2.0-alpha.13`               | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.13`                                    |
| `0.2.0-alpha.8`                | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.8`                                     |
| `0.2.0-alpha.7`                | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.7`                                     |
| `0.2.0-alpha.6`                | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.6`                                     |
| `0.2.0-alpha.2`                | `>=0.2.0-alpha.1 <0.3.0` | `0.2.0-alpha.2`                                     |
| `0.2.0-alpha.1`                | `>=0.2.0-alpha.1 <0.3.0` | `0.2.0-alpha.1`                                     |

How to use it is in the [package README](packages/invoicing/README.md). How to work on it is in [`AGENTS.md`](AGENTS.md). Licence: Apache-2.0.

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

The kit's ERP sample (`apps/erp-sample` in [eolent-react](https://github.com/eolent/eolent-react)) wires Parties and Invoicing exactly this way. The package README, [`packages/invoicing/README.md`](packages/invoicing/README.md), lists every export.
