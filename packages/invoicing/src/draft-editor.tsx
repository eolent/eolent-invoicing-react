import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ifMatch } from "@eolent/api-client";
import { Allowed, usePermission } from "@eolent/core/react";
import {
  LinesTable,
  ProblemAlert,
  submitOnModEnter,
  useIsoSuggestions,
  useLines,
  useT,
  useUnsavedChanges,
} from "@eolent/shell";
import type { LineDraft, LinesSpec, LinesState } from "@eolent/shell";
import { useChange, useResource } from "@eolent/shell/data";
import { Fields, StaleNotice, integerOrNull, numberOrNull, patchBody } from "@eolent/shell/forms";
import type { FieldSpec, Values } from "@eolent/shell/forms";
import { Badge, Button, Choice, ConfirmDialog, Spinner, Stack, Text } from "@eolent/ui";
import { useClient } from "./client.tsx";
import { useMoney, useNumber } from "./money.ts";
import { longPaymentTermDays } from "./settings.tsx";
import { asInvoicePatch, asPreviewBody, paymentMethodOptions } from "./types.ts";
import type {
  DraftLineBody,
  DraftPreviewResponse,
  InvoicePreviewResponse,
  InvoiceResponse,
} from "./types.ts";

const headerNames = [
  "currency",
  "issueDate",
  "taxPointDate",
  "dueDate",
  "paymentTermDays",
  "printLanguage",
  "bankAccountId",
  "note",
  "conversionRate",
  "paymentMethod",
  "discountPercent",
] as const;

type SavedLine = InvoiceResponse["lines"][number];
interface Option {
  readonly value: string;
  readonly label: string;
}

const textOrNull = (text: string | undefined): string | null => (text ?? "").trim() || null;

// The generated types say a number; what is not one is sent as typed, so the backend refuses it at its field.
const amountOrNull = (text: string | undefined): number | null => numberOrNull(text) as number | null;

/** One line as it is sent, whole. */
function lineBody(draft: LineDraft, saved: readonly SavedLine[]): DraftLineBody {
  const { values } = draft;
  const before = saved.find((line) => line.id === draft.id);
  const productId = textOrNull(values.productId);
  const unitPrice = amountOrNull(values.unitPrice);
  return {
    id: draft.id ?? null,
    productId,
    narration: textOrNull(values.narration),
    quantity: amountOrNull(values.quantity),
    unitPrice,
    // A line with a total and no unit price (made by another module) keeps its total; without both, the backend takes the price of the list.
    lineTotal:
      before?.unitPrice === null && unitPrice === null && before.productId === productId
        ? before.lineTotal
        : null,
    taxRateId: textOrNull(values.taxRateId),
    discountPercent: amountOrNull(values.discountPercent),
  };
}

function lineValues(line: object): Values {
  const saved = line as SavedLine;
  return {
    productId: saved.productId ?? "",
    narration: saved.narration,
    quantity: String(saved.quantity),
    unitPrice: saved.unitPrice === null ? "" : String(saved.unitPrice),
    taxRateId: saved.taxRateId,
    discountPercent: saved.discountPercent ? String(saved.discountPercent) : "",
  };
}

// A discount is shown as what it takes away.
const negated = (amount: number | null): number | null => (amount ? -amount : amount);

/** The answer of a preview as the totals and the computed cells read it: one property per row of VAT and of discount. */
function shownTotals(preview: InvoicePreviewResponse | DraftPreviewResponse): Record<string, unknown> {
  return {
    subtotal: preview.subtotal,
    totalLines: preview.totalLines,
    grandTotal: preview.grandTotal,
    ...Object.fromEntries(
      preview.vatRows.flatMap((row, index) => [
        [`vat${String(index)}`, row.vat],
        [`discount${String(index)}`, negated(row.discount)],
      ]),
    ),
    ...("lines" in preview
      ? {
          lines: preview.lines.map((line) => ({ ...line, discountAmount: negated(line.discountAmount) })),
        }
      : {}),
  };
}

interface EditorProps {
  readonly invoice: InvoiceResponse;
  /** The totals of the draft as it is saved; undefined while they are read. */
  readonly saved: InvoicePreviewResponse | undefined;
  readonly onSaved: () => void;
  readonly onReload: () => void;
  readonly onUnsaved: (unsaved: boolean) => void;
}

/**
 * A draft: its header and its lines in one form with one Save, which sends both in one request. The totals under the lines are the backend's preview of what is typed. Who may not change drafts gets the
 * header as it is, with no lines here and no Save.
 */
export function DraftEditor(props: EditorProps): ReactNode {
  const client = useClient();
  const { invoice } = props;
  const rates = useResource((signal) => client.get("/api/v1/tax-rates", { signal }), [client]);
  const products = useResource((signal) => client.get("/api/v1/products", { signal }), [client]);
  // What was typed into the header, over the invoice as it is now.
  const [edits, setEdits] = useState<Values>({});
  const [reverse, setReverse] = useState<boolean | undefined>(undefined);
  const [paidNow, setPaidNow] = useState<boolean | undefined>(undefined);
  // The version our own save made: the lines start again from the invoice of that version once it is read.
  const [savedVersion, setSavedVersion] = useState<string | undefined>(undefined);
  const [generation, setGeneration] = useState("");
  const change = useChange();
  if (savedVersion !== undefined && invoice.version === savedVersion) {
    setSavedVersion(undefined);
    setGeneration(savedVersion);
  }
  return (
    <DraftForm
      // Lines changed elsewhere start the form of the lines again; what else changes the invoice (its instalments) keeps what is typed.
      key={`${generation}|${JSON.stringify(invoice.lines)}`}
      {...props}
      ratesLoading={rates.result.state === "loading"}
      rates={
        rates.result.state === "done"
          ? rates.result.value.items.map((rate) => ({
              value: rate.id,
              label: `${rate.name} (${String(rate.ratePercent)} %)`,
            }))
          : []
      }
      products={
        products.result.state === "done"
          ? products.result.value.items.map((product) => ({ value: product.id, label: product.name }))
          : undefined
      }
      change={change}
      edits={edits}
      setEdits={setEdits}
      reverse={reverse}
      setReverse={setReverse}
      paidNow={paidNow === invoice.paidAtConfirmation ? undefined : paidNow}
      setPaidNow={setPaidNow}
      saving={savedVersion !== undefined}
      onDone={(version) => {
        setEdits({});
        setReverse(undefined);
        setPaidNow(undefined);
        setSavedVersion(version);
        props.onSaved();
      }}
    />
  );
}

function DraftForm(
  props: EditorProps & {
    readonly rates: readonly Option[];
    readonly ratesLoading: boolean;
    readonly products: readonly Option[] | undefined;
    readonly change: ReturnType<typeof useChange>;
    readonly edits: Values;
    readonly setEdits: (update: (previous: Values) => Values) => void;
    readonly reverse: boolean | undefined;
    readonly setReverse: (value: boolean) => void;
    readonly paidNow: boolean | undefined;
    readonly setPaidNow: (value: boolean) => void;
    readonly saving: boolean;
    readonly onDone: (version: string) => void;
  },
): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const number = useNumber();
  const iso = useIsoSuggestions();
  const allowed = usePermission("Invoicing.Invoices.Update");
  const { invoice, change, reverse, paidNow } = props;
  const seller = useResource(
    (signal) => client.get("/api/v1/sellers/{sellerId}", { path: { sellerId: invoice.sellerId }, signal }),
    [client, invoice.sellerId],
  );
  const accounts = seller.result.state === "done" ? seller.result.value.bankAccounts : [];
  const original: Values = {
    currency: invoice.currency,
    issueDate: invoice.issueDate,
    taxPointDate: invoice.taxPointDate,
    dueDate: invoice.dueDate,
    paymentTermDays: String(invoice.paymentTermDays),
    printLanguage: invoice.printLanguage ?? "",
    bankAccountId: invoice.bankAccountId ?? "",
    note: invoice.note ?? "",
    conversionRate: String(invoice.conversionRate),
    paymentMethod: invoice.paymentMethod,
    discountPercent: invoice.discountPercent ? String(invoice.discountPercent) : "",
  };
  // An agreed price is in the currency it was agreed in (PRD O4), and a schedule of instalments decides the due date (IP1): the backend refuses a change of either.
  const agreed = invoice.lines.some((line) => line.agreedPrice);
  const scheduled = invoice.instalments.length > 0;
  const values: Values = { ...original, ...props.edits };
  const changed = patchBody(values, original, headerNames);
  const specs: readonly FieldSpec[] = [
    {
      name: "currency",
      label: t("invoicing.field.currency"),
      ...(agreed
        ? { readOnly: true, help: t("invoicing.help.currencyAgreed") }
        : { help: t("invoicing.help.currency"), suggestions: iso.currencies }),
    },
    { name: "issueDate", label: t("invoicing.field.issueDate"), type: "date" },
    { name: "taxPointDate", label: t("invoicing.field.taxPointDate"), type: "date" },
    {
      name: "dueDate",
      label: t("invoicing.field.dueDate"),
      type: "date",
      ...(scheduled
        ? { readOnly: true, display: "date" as const, help: t("invoicing.help.dueFromInstalments") }
        : {}),
    },
    {
      name: "paymentTermDays",
      label: t("invoicing.field.paymentTerm"),
      type: "integer",
      ...(Number(values.paymentTermDays) > longPaymentTermDays ? { help: t("invoicing.terms.long") } : {}),
    },
    {
      name: "printLanguage",
      label: t("invoicing.field.printLanguage"),
      help: t("invoicing.help.language"),
      suggestions: iso.languages,
    },
    {
      name: "bankAccountId",
      label: t("invoicing.field.bankAccount"),
      type: "select",
      options: [
        { value: "", label: "" },
        ...accounts.map((account) => ({ value: account.id, label: account.name })),
      ],
    },
    { name: "conversionRate", label: t("invoicing.field.conversionRate"), type: "decimal" },
    { name: "discountPercent", label: t("invoicing.field.documentDiscount"), type: "decimal" },
    {
      name: "paymentMethod",
      label: t("invoicing.field.paymentMethod"),
      type: "select",
      options: paymentMethodOptions(t, values.paymentMethod ?? ""),
    },
    { name: "note", label: t("invoicing.field.note"), type: "textarea" },
  ];

  // The rate of a new line: the only one there is, else the one chosen last.
  const [lastRate, setLastRate] = useState("");
  const onlyRate = props.rates.length === 1 ? props.rates[0]?.value : undefined;
  // A saved line may have a rate or a product that the lists no longer offer: it stays a choice of its line.
  const rateOptions: Option[] = [{ value: "", label: "" }, ...props.rates];
  const productOptions: Option[] = [{ value: "", label: "" }, ...(props.products ?? [])];
  for (const line of invoice.lines) {
    if (!rateOptions.some((option) => option.value === line.taxRateId)) {
      rateOptions.push({ value: line.taxRateId, label: `${number(line.taxRatePercent)} %` });
    }
    if (line.productId !== null && !productOptions.some((option) => option.value === line.productId)) {
      productOptions.push({ value: line.productId, label: line.narration });
    }
  }
  // The latest answer of the preview: which rows of VAT the totals have.
  const [previewed, setPreviewed] = useState<DraftPreviewResponse | undefined>(undefined);
  const totals = previewed ?? props.saved;
  const currency = values.currency ?? invoice.currency;
  const amount = (name: string, label: string): FieldSpec => ({
    name,
    label,
    type: "decimal",
    display: "money",
    currency,
  });
  const discounted = invoice.lines.some((line) => line.discountAmount !== 0);
  const documentDiscount = amountOrNull(values.discountPercent);
  const spec: LinesSpec = {
    title: t("invoicing.lines.title"),
    specs: [
      {
        name: "productId",
        label: t("invoicing.field.product"),
        type: "select",
        options: productOptions,
        // What names a removed line.
        labelField: "narration",
      },
      { name: "narration", label: t("invoicing.field.narration") },
      { name: "quantity", label: t("invoicing.field.quantity"), type: "decimal" },
      { name: "unitPrice", label: t("invoicing.field.unitPrice"), type: "decimal" },
      { name: "taxRateId", label: t("invoicing.field.taxRate"), type: "select", options: rateOptions },
      { name: "discountPercent", label: t("invoicing.field.discount"), type: "decimal" },
    ],
    computed: [
      ...(discounted || previewed?.lines.some((line) => line.discountAmount) === true
        ? [amount("discountAmount", t("invoicing.field.discountAmount"))]
        : []),
      amount("lineTotal", t("invoicing.field.lineTotal")),
    ],
    totals: [
      ...(documentDiscount
        ? [
            amount("subtotal", t("invoicing.field.subtotal")),
            ...(totals?.vatRows ?? []).map((row, index) =>
              amount(
                `discount${String(index)}`,
                t("invoicing.totals.discountRow", {
                  percent: number(documentDiscount),
                  rate: number(row.ratePercent),
                }),
              ),
            ),
          ]
        : []),
      amount("totalLines", t("invoicing.field.totalLines")),
      ...(totals?.vatRows ?? []).map((row, index) =>
        amount(
          `vat${String(index)}`,
          t("invoicing.totals.vatRow", { rate: row.ratePercent, base: money(row.base, currency) }),
        ),
      ),
      amount("grandTotal", t("invoicing.field.grandTotal")),
    ],
    valuesOf: lineValues,
    empty: { quantity: "1", taxRateId: onlyRate ?? lastRate },
  };
  const lines = useLines(
    spec,
    invoice.lines.map((line) => ({ ...line, discountAmount: negated(line.discountAmount) })),
  );

  const head: Record<string, unknown> = {
    id: invoice.id,
    sellerId: invoice.sellerId,
    customerCompanyId: invoice.customerCompanyId,
    currency: textOrNull(values.currency),
    issueDate: textOrNull(values.issueDate),
    taxPointDate: textOrNull(values.taxPointDate),
    discountPercent: documentDiscount,
    conversionRate: amountOrNull(values.conversionRate),
  };
  const preview = async (drafts: readonly LineDraft[], signal: AbortSignal): Promise<object> => {
    const answer = await client.post("/api/v1/invoices/actions/preview", {
      body: asPreviewBody({ ...head, lines: drafts.map((draft) => lineBody(draft, invoice.lines)) }),
      signal,
    });
    if (!signal.aborted) {
      setPreviewed(answer);
    }
    return shownTotals(answer);
  };

  // The product of each row whose price was asked last, and the rows with a price the person typed since: a late answer for another product, or over a typed price, is not applied.
  const asked = useRef(new Map<string, string>());
  const typedPrice = useRef(new Set<string>());
  const [priceNote, setPriceNote] = useState<{ readonly key: string; readonly text: string } | undefined>(
    undefined,
  );
  const offerPrice = (key: string, productId: string): void => {
    asked.current.set(key, productId);
    typedPrice.current.delete(key);
    setPriceNote(undefined);
    if (productId === "") {
      return;
    }
    void client
      .get("/api/v1/invoices/{invoiceId}/price", { path: { invoiceId: invoice.id }, query: { productId } })
      .then((answer) => {
        if (asked.current.get(key) !== productId) {
          return;
        }
        const price = answer as { found: boolean; unitPrice: number | null };
        if (price.found && price.unitPrice !== null) {
          if (!typedPrice.current.has(key)) {
            lines.change(key, "unitPrice", String(price.unitPrice));
          }
          setPriceNote({ key, text: t("invoicing.lines.priceFromList") });
        } else {
          setPriceNote({ key, text: t("invoicing.lines.noPrice") });
        }
      })
      .catch(() => {
        setPriceNote(undefined);
      });
  };

  // A line with a price agreed in the source cannot be entered again (the agreement cannot be sent): removing it asks first.
  const [removing, setRemoving] = useState<string | undefined>(undefined);
  const isAgreed = (line: object | undefined): boolean =>
    (line as SavedLine | undefined)?.agreedPrice === true;
  const editor: LinesState = {
    ...lines,
    change: (key, field, value) => {
      if (field === "unitPrice") {
        typedPrice.current.add(key);
      }
      if (field === "taxRateId") {
        setLastRate(value);
      }
      lines.change(key, field, value);
      if (field === "productId") {
        offerPrice(key, value);
      }
    },
    remove: (key) => {
      if (isAgreed(lines.rows.find((row) => row.key === key)?.line)) {
        setRemoving(key);
      } else {
        lines.remove(key);
      }
    },
  };
  const present = lines.rows.filter((row) => !row.removed);
  const lineNumber = (key: string): number => present.findIndex((row) => row.key === key) + 1;

  const headChanged = Object.keys(changed).length > 0 || reverse !== undefined || paidNow !== undefined;
  const hasChanges = !props.saving && (headChanged || (allowed && lines.dirty));
  useUnsavedChanges(hasChanges);
  const { onUnsaved } = props;
  useEffect(() => {
    onUnsaved(hasChanges);
    return () => {
      onUnsaved(false);
    };
  }, [hasChanges, onUnsaved]);

  const disabled = change.pending || props.saving || !allowed;
  const save = (): void => {
    if (!allowed || !hasChanges) {
      return;
    }
    const sent = lines.dirty ? lines.check() : undefined;
    if (lines.dirty && sent === undefined) {
      return;
    }
    const body: Record<string, unknown> = { ...changed };
    if (changed.paymentTermDays !== undefined) {
      body.paymentTermDays = integerOrNull(changed.paymentTermDays ?? undefined);
    }
    if (changed.conversionRate !== undefined) {
      body.conversionRate = numberOrNull(changed.conversionRate ?? undefined);
    }
    if (changed.discountPercent !== undefined) {
      body.discountPercent = numberOrNull(changed.discountPercent ?? undefined);
    }
    if (reverse !== undefined) {
      body.isReverseCharge = reverse;
    }
    if (paidNow !== undefined) {
      body.paidAtConfirmation = paidNow;
    }
    // Lines that were not touched are not sent: they stay as they are.
    if (sent !== undefined) {
      body.lines = sent.map((draft) => lineBody(draft, invoice.lines));
    }
    void change
      .run(() =>
        client.patch("/api/v1/invoices/{invoiceId}", {
          path: { invoiceId: invoice.id },
          body: asInvoicePatch(body),
          headers: { "If-Match": ifMatch(invoice) },
        }),
      )
      .then((saved) => {
        if (saved !== undefined) {
          props.onDone(saved.version);
        }
      });
  };

  return (
    <>
      <form
        noValidate
        onKeyDown={submitOnModEnter}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Stack>
          <Fields
            prefix="invoice"
            columns={2}
            specs={specs}
            values={values}
            errors={change.fields}
            disabled={disabled}
            onChange={(name, value) => {
              props.setEdits((previous) => ({ ...previous, [name]: value }));
            }}
          />
          <Text as="div" size="base">
            <Choice
              id="invoice-reverse"
              label={t("invoicing.field.reverseCharge")}
              checked={reverse ?? invoice.isReverseCharge}
              disabled={disabled}
              onChange={(event) => {
                props.setReverse(event.target.checked);
              }}
            />
          </Text>
          <Text as="div" size="base">
            <Choice
              id="invoice-paid-at-confirmation"
              label={t("invoicing.field.paidAtConfirmation")}
              checked={paidNow ?? invoice.paidAtConfirmation}
              disabled={disabled}
              onChange={(event) => {
                props.setPaidNow(event.target.checked);
              }}
            />
          </Text>
          {/* A line added before the tax rates are read would miss the only one. */}
          {allowed && props.ratesLoading ? <Spinner label={t("shell.loading")} /> : null}
          {allowed && !props.ratesLoading ? (
            <>
              <LinesTable
                lines={editor}
                prefix="invoice-line"
                errors={change.fields}
                disabled={disabled}
                preview={preview}
                head={JSON.stringify(head)}
                record={props.saved === undefined ? {} : shownTotals(props.saved)}
                // A refused field of the header keeps the focus.
                focusErrors={!specs.some((field) => change.fields[field.name] !== undefined)}
              />
              {props.products?.length === 0 ? (
                <Text size="sm" tone="muted">
                  {t("invoicing.lines.noProducts")}
                </Text>
              ) : null}
              <div role="status">
                {priceNote === undefined || lineNumber(priceNote.key) === 0 ? null : (
                  <Text size="sm" tone="muted">
                    {t("shell.lines.line", { line: lineNumber(priceNote.key) })}: {priceNote.text}
                  </Text>
                )}
              </div>
              {present
                .filter((row) => isAgreed(row.line))
                .map((row) => (
                  <Text key={row.key} size="sm" tone="muted">
                    {t("shell.lines.line", { line: lineNumber(row.key) })}:{" "}
                    <Badge variant="outline">{t("invoicing.lines.agreedPrice")}</Badge>{" "}
                    {t("invoicing.lines.agreedHint")}
                  </Text>
                ))}
            </>
          ) : null}
          <StaleNotice
            stale={change.stale}
            onReload={() => {
              change.clear();
              props.onReload();
            }}
            title={t("invoicing.stale.title")}
            detail={t("invoicing.stale.detail")}
            reloadLabel={t("invoicing.stale.reload")}
          />
          {change.problem === undefined || change.stale ? null : (
            <ProblemAlert problem={change.problem} allItems />
          )}
          <Allowed permission="Invoicing.Invoices.Update">
            <Stack direction="horizontal" justify="end">
              <Button type="submit" disabled={disabled || !hasChanges}>
                {t("invoicing.save")}
              </Button>
            </Stack>
          </Allowed>
        </Stack>
      </form>
      <ConfirmDialog
        open={removing !== undefined}
        title={t("invoicing.lines.removeAgreed.title")}
        confirmLabel={t("invoicing.lines.remove")}
        cancelLabel={t("invoicing.cancel")}
        destructive
        onConfirm={() => {
          if (removing !== undefined) {
            lines.remove(removing);
          }
          setRemoving(undefined);
        }}
        onCancel={() => {
          setRemoving(undefined);
        }}
      >
        {t("invoicing.lines.removeAgreed.detail")}
      </ConfirmDialog>
    </>
  );
}
