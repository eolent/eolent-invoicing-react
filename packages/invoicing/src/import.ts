// What _Import from Excel_ of the products and of the prices of a price list needs (hub spec/import.md): the columns of the file and the call of the import operation.
import { useMemo } from "react";
import { useT } from "@eolent/shell";
import type { ImportDescription } from "@eolent/shell";
import type { InvoicingOperations } from "./api.ts";
import { useClient } from "./client.tsx";

type ProductImportBody =
  InvoicingOperations["invoicingProductsImport"]["requestBody"]["content"]["application/json"];
type PriceImportBody =
  InvoicingOperations["invoicingProductPricesImport"]["requestBody"]["content"]["application/json"];

// One Idempotency-Key per confirmed import: a repeat of it creates nothing twice.
const keyed = (idempotencyKey: string | undefined): { headers?: { "Idempotency-Key": string } } =>
  idempotencyKey === undefined ? {} : { headers: { "Idempotency-Key": idempotencyKey } };

/** A product is told apart by its code (SKU); its unit is written by name. */
export function useProductImport(): ImportDescription {
  const t = useT();
  const client = useClient();
  return useMemo<ImportDescription>(
    () => ({
      permissions: ["Invoicing.Products.Import", "Invoicing.Catalog.Manage"],
      columns: [
        { name: "name", label: t("invoicing.field.name"), type: "string", required: true },
        { name: "sku", label: t("invoicing.field.sku"), type: "string" },
        { name: "unitId", label: t("invoicing.field.unit"), type: "guid", required: true, textName: "unit" },
      ],
      keyName: "sku",
      run: (rows, { dryRun, idempotencyKey, signal }) =>
        client.post("/api/v1/products/actions/import", {
          body: { dryRun, rows } as unknown as ProductImportBody,
          ...keyed(idempotencyKey),
          signal,
        }),
    }),
    [client, t],
  );
}

/** The prices of one price list: the file names each product by its code, and every row goes into this list. A price the list already has for the product and currency is skipped. */
export function usePriceImport(priceListId: string): ImportDescription {
  const t = useT();
  const client = useClient();
  return useMemo<ImportDescription>(
    () => ({
      permissions: ["Invoicing.ProductPrices.Import", "Invoicing.Catalog.Manage"],
      columns: [
        {
          name: "productId",
          label: t("invoicing.import.productCode"),
          type: "guid",
          required: true,
          textName: "product",
        },
        { name: "currency", label: t("invoicing.field.currency"), type: "string" },
        { name: "unitPrice", label: t("invoicing.field.unitPrice"), type: "decimal", required: true },
      ],
      keyName: ["productId", "currency"],
      run: (rows, { dryRun, idempotencyKey, signal }) =>
        client.post("/api/v1/prices/actions/import", {
          body: { dryRun, rows: rows.map((row) => ({ ...row, priceListId })) } as unknown as PriceImportBody,
          ...keyed(idempotencyKey),
          signal,
        }),
    }),
    [client, t, priceListId],
  );
}
