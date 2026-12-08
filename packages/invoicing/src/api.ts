import { createClientFor } from "@eolent/api-client";
import type { ClientOf, ClientOptions } from "@eolent/api-client";
import type { FilterableProperties } from "./generated/filterable.ts";
import type { SortableProperties } from "./generated/sortable.ts";
import type { components, operations, paths } from "./generated/schema.ts";

/** The client of a backend with the Invoicing and Parties modules: typed from `openapi/invoicing.v1.json`, the golden description of eolent-invoicing-dotnet at the same version (Invoicing, and Parties, whose companies the screens search). */
export type InvoicingClient = ClientOf<paths, FilterableProperties, SortableProperties>;

/** Creates the client of a backend with the Invoicing and Parties modules; the options are those of `createClient` of `@eolent/api-client`. */
export function createInvoicingClient(options: ClientOptions): InvoicingClient {
  return createClientFor<paths, FilterableProperties, SortableProperties>(options);
}

export type {
  components as InvoicingComponents,
  FilterableProperties as InvoicingFilterableProperties,
  SortableProperties as InvoicingSortableProperties,
  operations as InvoicingOperations,
  paths as InvoicingPaths,
};
