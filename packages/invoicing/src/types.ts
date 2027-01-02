import type { InvoicingPaths } from "./api.ts";

type JsonBody<Op> = Op extends { responses: { 200: { content: { "application/json": infer B } } } }
  ? B
  : never;
type JsonRequest<Op> = Op extends { requestBody: { content: { "application/json": infer B } } } ? B : never;

/** A unit as the API shows it. */
export type UnitResponse = JsonBody<InvoicingPaths["/api/v1/units/{unitId}"]["get"]>;
/** A customer group as the API shows it. */
export type CustomerGroupResponse = JsonBody<
  InvoicingPaths["/api/v1/customer-groups/{customerGroupId}"]["get"]
>;
/** A tax rate as the API shows it. */
export type TaxRateResponse = JsonBody<InvoicingPaths["/api/v1/tax-rates/{taxRateId}"]["get"]>;
/** A product as the API shows it. */
export type ProductResponse = JsonBody<InvoicingPaths["/api/v1/products/{productId}"]["get"]>;
/** A price list as the API shows it. */
export type PriceListResponse = JsonBody<InvoicingPaths["/api/v1/price-lists/{priceListId}"]["get"]>;
/** A seller as the API shows it, with its bank accounts and series. */
export type SellerResponse = JsonBody<InvoicingPaths["/api/v1/sellers/{sellerId}"]["get"]>;

// The generated create bodies list every property as required (each may be null) while a form builds them from its fields; the backend's validators decide what must have a value.
type Fields = Record<string, string | number | boolean | null>;

/** The create body of a unit from the fields of a form. */
export const asUnitBody = (fields: Fields): JsonRequest<InvoicingPaths["/api/v1/units"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/units"]["post"]>;
/** The create body of a customer group from the fields of a form. */
export const asGroupBody = (fields: Fields): JsonRequest<InvoicingPaths["/api/v1/customer-groups"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/customer-groups"]["post"]>;
/** The create body of a tax rate from the fields of a form. */
export const asTaxRateBody = (fields: Fields): JsonRequest<InvoicingPaths["/api/v1/tax-rates"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/tax-rates"]["post"]>;
/** The create body of a product from the fields of a form. */
export const asProductBody = (fields: Fields): JsonRequest<InvoicingPaths["/api/v1/products"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/products"]["post"]>;
/** The create body of a price list from the fields of a form. */
export const asPriceListBody = (fields: Fields): JsonRequest<InvoicingPaths["/api/v1/price-lists"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/price-lists"]["post"]>;
/** The create body of a seller from the fields of a form. */
export const asSellerBody = (fields: Fields): JsonRequest<InvoicingPaths["/api/v1/sellers"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/sellers"]["post"]>;
/** The create body of a bank account from the fields of a form. */
export const asBankAccountBody = (
  fields: Fields,
): JsonRequest<InvoicingPaths["/api/v1/sellers/{sellerId}/bank-accounts"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/sellers/{sellerId}/bank-accounts"]["post"]>;
/** The create body of a number series from the fields of a form. */
export const asSeriesBody = (
  fields: Fields,
): JsonRequest<InvoicingPaths["/api/v1/sellers/{sellerId}/series"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/sellers/{sellerId}/series"]["post"]>;
/** The create body of a price from the fields of a form. */
export const asPriceBody = (
  fields: Fields,
): JsonRequest<InvoicingPaths["/api/v1/price-lists/{priceListId}/prices"]["post"]> =>
  fields as unknown as JsonRequest<InvoicingPaths["/api/v1/price-lists/{priceListId}/prices"]["post"]>;

/** The change of a tax rate from the fields of a form (numbers already converted). */
export function asTaxRatePatch(
  fields: Record<string, unknown>,
): NonNullable<
  InvoicingPaths["/api/v1/tax-rates/{taxRateId}"]["patch"]["requestBody"]
>["content"]["application/merge-patch+json"] {
  const patch: unknown = fields;
  return patch as NonNullable<
    InvoicingPaths["/api/v1/tax-rates/{taxRateId}"]["patch"]["requestBody"]
  >["content"]["application/merge-patch+json"];
}

/** The change of a seller from the fields of a form (numbers already converted). */
export function asSellerPatch(
  fields: Record<string, unknown>,
): NonNullable<
  InvoicingPaths["/api/v1/sellers/{sellerId}"]["patch"]["requestBody"]
>["content"]["application/merge-patch+json"] {
  const patch: unknown = fields;
  return patch as NonNullable<
    InvoicingPaths["/api/v1/sellers/{sellerId}"]["patch"]["requestBody"]
  >["content"]["application/merge-patch+json"];
}

/** An invoice as the API shows it (`GET /api/v1/invoices/{invoiceId}`): a draft or a confirmed invoice with its lines, VAT rows and totals. */
export type InvoiceResponse = JsonBody<InvoicingPaths["/api/v1/invoices/{invoiceId}"]["get"]>;
/** The totals of an invoice as its lines are now, computed by the backend and saved nowhere. */
export type InvoicePreviewResponse = JsonBody<InvoicingPaths["/api/v1/invoices/{invoiceId}/preview"]["get"]>;

/** A credit note as the API shows it (`GET /api/v1/credit-notes/{creditNoteId}`): a draft or a confirmed one, with its lines and VAT rows; its amounts are signed differences. */
export type CreditNoteResponse = JsonBody<InvoicingPaths["/api/v1/credit-notes/{creditNoteId}"]["get"]>;

/** The create body of an invoice draft from the fields of a form. */
export function asInvoiceBody(
  fields: Record<string, unknown>,
): JsonRequest<InvoicingPaths["/api/v1/invoices"]["post"]> {
  const body: unknown = fields;
  return body as JsonRequest<InvoicingPaths["/api/v1/invoices"]["post"]>;
}

/** A line of a draft as it is sent: with its `id` it changes that line, without one it is a new one. */
export type DraftLineBody = NonNullable<
  JsonRequest<InvoicingPaths["/api/v1/invoices/actions/preview"]["post"]>["lines"]
>[number];

/** What the preview of unsaved input takes: the body of a create, with the id of a saved invoice. */
export function asPreviewBody(
  fields: Record<string, unknown>,
): JsonRequest<InvoicingPaths["/api/v1/invoices/actions/preview"]["post"]> {
  const body: unknown = fields;
  return body as JsonRequest<InvoicingPaths["/api/v1/invoices/actions/preview"]["post"]>;
}

/** The change of a draft, its header and the whole set of its lines (`lines` left out: they stay as they are). */
export function asInvoicePatch(
  fields: Record<string, unknown>,
): NonNullable<
  InvoicingPaths["/api/v1/invoices/{invoiceId}"]["patch"]["requestBody"]
>["content"]["application/merge-patch+json"] {
  const patch: unknown = fields;
  return patch as NonNullable<
    InvoicingPaths["/api/v1/invoices/{invoiceId}"]["patch"]["requestBody"]
  >["content"]["application/merge-patch+json"];
}

/** What the typed header and lines of a draft make, computed by the backend: null where it cannot be computed yet. */
export type DraftPreviewResponse = JsonBody<InvoicingPaths["/api/v1/invoices/actions/preview"]["post"]>;

/** The payment methods the backend knows; a value outside the list (a newer backend) is still shown, as it is, and kept when the form is saved. */
export const paymentMethods = [
  "bankTransfer",
  "qrPayment",
  "cash",
  "card",
  "cashOnDelivery",
  "voucher",
  "cheque",
  "virtualAsset",
  "offset",
  "other",
] as const;

/** The options of a payment method select: the known methods, plus the current value when it is not one of them. */
export function paymentMethodOptions(
  t: (key: string) => string,
  current: string,
): readonly { readonly value: string; readonly label: string }[] {
  const known = paymentMethods.map((method) => ({
    value: method,
    label: t(`invoicing.paymentMethod.${method}`),
  }));
  return (paymentMethods as readonly string[]).includes(current) || current === ""
    ? known
    : [...known, { value: current, label: current }];
}
