import { useCompanyNames } from "./picker.tsx";
import type { CreditNoteResponse, InvoiceResponse } from "./types.ts";

// A confirmed document keeps what it was issued with (`snapshot`): that is shown, not what the records say now. A draft has none, and a document confirmed before the backend kept it may lack it or
// a part of it: then the records are read as for a draft.

type Document = InvoiceResponse | CreditNoteResponse;

/** The name of the customer of each of these documents: the kept one, else the name the company has now, which is read only for the documents that keep none. */
export function useCustomerNames(documents: readonly Document[]): (document: Document) => string {
  const live = useCompanyNames(
    documents
      .filter((document) => document.snapshot?.customer.name === undefined)
      .map((document) => document.customerCompanyId),
  );
  return (document) => document.snapshot?.customer.name ?? live(document.customerCompanyId);
}

/** The number of the invoice a credit note corrects, as the credit note keeps it. */
export const correctedNumber = (note: CreditNoteResponse): string =>
  note.snapshot?.correctedDocumentNumber ?? note.correctedDocumentNumber ?? "";
