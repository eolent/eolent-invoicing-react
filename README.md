# eolent-invoicing-react

The React implementation of the **Invoicing** add-on module of [Eolent](https://github.com/eolent/eolent): the npm package [`@eolent/invoicing`](packages/invoicing/README.md), the screens of sellers with series and bank accounts, tax rates, the catalog (units, products, customer groups, price lists, customer settings) and sales invoices, as a frontend module for the Eolent shell.

It is an add-on, not part of the kit (hub ADR 0013): it is built on the kit's published packages (`@eolent/api-client`, `@eolent/core`, `@eolent/shell`, `@eolent/ui` from [eolent-react](https://github.com/eolent/eolent-react)), which it takes as peer dependencies, and it is released together with the .NET module, [eolent-invoicing-dotnet](https://github.com/eolent/eolent-invoicing-dotnet), with the same version. Its API types are generated from that repository's golden OpenAPI description, which has the Invoicing operations and those of Parties (the screens search its companies). The backend needs both modules.

| Version of `@eolent/invoicing` | Kit (`@eolent/*`)        | Backend (`Eolent.Invoicing`, with `Eolent.Parties`) |
| ------------------------------ | ------------------------ | --------------------------------------------------- |
| `0.2.0-alpha.3`                | `>=0.2.0-alpha.6 <0.3.0` | `0.2.0-alpha.3`                                     |
| `0.2.0-alpha.2`                | `>=0.2.0-alpha.1 <0.3.0` | `0.2.0-alpha.2`                                     |
| `0.2.0-alpha.1`                | `>=0.2.0-alpha.1 <0.3.0` | `0.2.0-alpha.1`                                     |

How to use it is in the [package README](packages/invoicing/README.md). How to work on it is in [`AGENTS.md`](AGENTS.md). Licence: Apache-2.0.
