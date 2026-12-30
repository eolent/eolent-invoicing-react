import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ifMatch } from "@eolent/api-client";
import { Allowed, usePermission } from "@eolent/core/react";
import { ProblemAlert, useDate, useIsoSuggestions, useT, useUnsavedChanges } from "@eolent/shell";
import { useChange, useResource } from "@eolent/shell/data";
import { Fields, StaleNotice, integerOrNull, numberOrNull, patchBody } from "@eolent/shell/forms";
import type { FieldSpec, Values } from "@eolent/shell/forms";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Aside,
  Badge,
  Button,
  Choice,
  Columns,
  ConfirmDialog,
  Detail,
  DetailList,
  FieldAction,
  Heading,
  Input,
  Link,
  Panel,
  RowActions,
  Section,
  Select,
  Spinner,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@eolent/ui";
import { useClient } from "./client.tsx";
import { useMoney, useNumber } from "./money.ts";
import { useCompanyNames } from "./picker.tsx";
import { CreditWarning } from "./credit-warning.tsx";
import { localDay } from "./dates.ts";
import { Instalments } from "./instalments.tsx";
import { longPaymentTermDays } from "./settings.tsx";
import { asLineBody, asLinePatch, paymentMethodOptions } from "./types.ts";
import type { InvoicePreviewResponse, InvoiceResponse } from "./types.ts";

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

/** The editor of one invoice: a draft is changed (header and lines) with the totals the backend computes after every change, confirmed (it takes its number) and printed through a print link; a confirmed invoice is read only. */
export function InvoiceEditor(props: {
  readonly id: string;
  readonly onChanged: () => void;
  readonly onOpen: (id: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const { result, reload } = useResource(
    (signal) =>
      // What is due of a schedule of instalments is asked for the person's own day.
      client.get("/api/v1/invoices/{invoiceId}", {
        path: { invoiceId: props.id },
        query: { asOf: localDay() },
        signal,
      }),
    [client, props.id],
  );
  if (result.state === "loading") {
    return <Spinner label={t("shell.loading")} />;
  }
  if (result.state === "failed") {
    return <ProblemAlert problem={result.problem} onRetry={reload} />;
  }
  return (
    <Loaded
      invoice={result.value}
      onReload={reload}
      onChanged={() => {
        reload();
        props.onChanged();
      }}
      onOpen={props.onOpen}
      onClose={props.onClose}
    />
  );
}

function Loaded(props: {
  readonly invoice: InvoiceResponse;
  readonly onReload: () => void;
  readonly onChanged: () => void;
  readonly onOpen: (id: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useT();
  const money = useMoney();
  const { invoice } = props;
  const draft = invoice.status === "draft";
  const customer = useCompanyNames([invoice.customerCompanyId])(invoice.customerCompanyId);
  const client = useClient();
  // The totals of a draft are computed by the backend, read again after every change; the schedule of instalments compares itself with them.
  const preview = useResource(
    async (signal) =>
      draft
        ? client.get("/api/v1/invoices/{invoiceId}/preview", { path: { invoiceId: invoice.id }, signal })
        : undefined,
    [client, invoice.id, invoice.version, draft],
  );
  const previewed = preview.result.state === "done" ? preview.result.value : undefined;
  return (
    <Section
      title={
        <>
          {invoice.documentNumber ?? t("invoicing.invoices.draftNumber")}{" "}
          <Badge variant={draft ? "secondary" : "default"}>{t(`invoicing.status.${invoice.status}`)}</Badge>
        </>
      }
      actions={
        <Button variant="outline" size="sm" onClick={props.onClose}>
          {t("invoicing.close")}
        </Button>
      }
      footer={
        // The actions on the whole invoice stay at the bottom of the window while the lines above them scroll.
        <Actions
          invoice={invoice}
          customer={customer}
          onChanged={props.onChanged}
          onOpen={props.onOpen}
          onClose={props.onClose}
        />
      }
    >
      <Columns aside="lg" gap="xl">
        <Stack gap="xl">
          <Text size="base" tone="muted">
            {customer}
          </Text>
          {invoice.source ? (
            <Text size="sm" tone="muted">
              {t("invoicing.source.createdFrom", {
                module: invoice.source.module,
                type: invoice.source.type,
                label: invoice.source.label ?? invoice.source.id,
              })}
            </Text>
          ) : null}
          {draft ? <CreditWarning invoice={invoice} /> : null}
          {draft ? (
            <Header invoice={invoice} onSaved={props.onChanged} onReload={props.onReload} />
          ) : (
            <ReadOnlyHeader invoice={invoice} />
          )}
          <Lines invoice={invoice} draft={draft} onChanged={props.onChanged} onReload={props.onReload} />
          <Instalments
            invoice={invoice}
            grandTotal={draft ? previewed?.grandTotal : (invoice.grandTotal ?? undefined)}
            onChanged={props.onChanged}
            onReload={props.onReload}
          />
        </Stack>
        {/* The summary stays in view beside the lines on a wide window, and follows them on a narrow one. */}
        <Aside sticky="lg">
          {draft && preview.result.state === "failed" ? (
            <ProblemAlert problem={preview.result.problem} onRetry={preview.reload} />
          ) : (
            <Totals invoice={invoice} draft={draft} preview={previewed} money={money} />
          )}
        </Aside>
      </Columns>
    </Section>
  );
}

/** The text of a payment state; a value this version does not know is shown as it is. */
export function paymentStateLabel(t: (key: string) => string, state: string): string {
  return ["unpaid", "partlyPaid", "paid"].includes(state) ? t(`invoicing.paymentState.${state}`) : state;
}

function ReadOnlyHeader(props: { readonly invoice: InvoiceResponse }): ReactNode {
  const t = useT();
  const date = useDate();
  const number = useNumber();
  const { invoice } = props;
  // An optional field that has no value is left out rather than shown as a label over nothing.
  const rows = (
    [
      ["invoicing.field.issueDate", date(invoice.issueDate)],
      ["invoicing.field.taxPointDate", date(invoice.taxPointDate)],
      ["invoicing.field.dueDate", date(invoice.dueDate)],
      ["invoicing.field.currency", invoice.currency],
      [
        "invoicing.field.paymentMethod",
        paymentMethodOptions(t, invoice.paymentMethod).find((o) => o.value === invoice.paymentMethod)
          ?.label ?? invoice.paymentMethod,
      ],
      ["invoicing.field.printLanguage", invoice.printLanguage ?? ""],
      ["invoicing.field.note", invoice.note ?? ""],
      [
        "invoicing.field.documentDiscount",
        invoice.discountPercent ? `${number(invoice.discountPercent)} %` : "",
      ],
    ] as const
  ).filter(
    ([label, value]) =>
      value !== "" ||
      !["invoicing.field.printLanguage", "invoicing.field.note", "invoicing.field.documentDiscount"].includes(
        label,
      ),
  );
  return (
    <DetailList
      columns={{ base: 2, md: 3 }}
      gap="xl"
      rowGap="xs"
      size="base"
      note={
        invoice.isReverseCharge ? (
          <Badge variant="secondary">{t("invoicing.field.reverseCharge")}</Badge>
        ) : null
      }
    >
      {rows.map(([label, value]) => (
        <Detail key={label} look="plain" label={t(label)}>
          {value}
        </Detail>
      ))}
    </DetailList>
  );
}

function Header(props: {
  readonly invoice: InvoiceResponse;
  readonly onSaved: () => void;
  readonly onReload: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const change = useChange();
  const allowed = usePermission("Invoicing.Invoices.Update");
  const { invoice } = props;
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
  const iso = useIsoSuggestions();
  const [edits, setEdits] = useState<Values>({});
  const [reverse, setReverse] = useState<boolean | undefined>(undefined);
  const [paidNowEdit, setPaidNowEdit] = useState<boolean | undefined>(undefined);
  const paidNow = paidNowEdit === invoice.paidAtConfirmation ? undefined : paidNowEdit;
  const values: Values = { ...original, ...edits };
  const changed = patchBody(values, original, headerNames);
  const reverseCharge = reverse ?? invoice.isReverseCharge;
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
  const hasChanges = Object.keys(changed).length > 0 || reverse !== undefined || paidNow !== undefined;
  useUnsavedChanges(hasChanges);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!allowed) {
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
        void change
          .run(() =>
            client.patch("/api/v1/invoices/{invoiceId}", {
              path: { invoiceId: invoice.id },
              body,
              headers: { "If-Match": ifMatch(invoice) },
            }),
          )
          .then((saved) => {
            if (saved !== undefined) {
              setEdits({});
              setReverse(undefined);
              setPaidNowEdit(undefined);
              props.onSaved();
            }
          });
      }}
    >
      <Stack>
        <Fields
          prefix="invoice"
          columns={2}
          specs={specs}
          values={values}
          errors={change.fields}
          disabled={change.pending || !allowed}
          onChange={(name, value) => {
            setEdits((previous) => ({ ...previous, [name]: value }));
          }}
        />
        <Text as="div" size="base">
          <Choice
            id="invoice-reverse"
            label={t("invoicing.field.reverseCharge")}
            checked={reverseCharge}
            disabled={change.pending || !allowed}
            onChange={(event) => {
              setReverse(event.target.checked);
            }}
          />
        </Text>
        <Text as="div" size="base">
          <Choice
            id="invoice-paid-at-confirmation"
            label={t("invoicing.field.paidAtConfirmation")}
            checked={paidNow ?? invoice.paidAtConfirmation}
            disabled={change.pending || !allowed}
            onChange={(event) => {
              setPaidNowEdit(event.target.checked);
            }}
          />
        </Text>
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
        {change.problem === undefined || change.stale ? null : <ProblemAlert problem={change.problem} />}
        <Allowed permission="Invoicing.Invoices.Update">
          <Stack direction="horizontal" justify="end">
            <Button type="submit" disabled={change.pending || !hasChanges}>
              {t("invoicing.save")}
            </Button>
          </Stack>
        </Allowed>
      </Stack>
    </form>
  );
}

function Lines(props: {
  readonly invoice: InvoiceResponse;
  readonly draft: boolean;
  readonly onChanged: () => void;
  readonly onReload: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const number = useNumber();
  const change = useChange();
  const allowed = usePermission("Invoicing.Invoices.Update");
  const { invoice } = props;
  const rates = useResource((signal) => client.get("/api/v1/tax-rates", { signal }), [client]);
  const products = useResource((signal) => client.get("/api/v1/products", { signal }), [client]);
  const [values, setValues] = useState<Values>({ quantity: "1" });
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  // The line being edited may be gone after a reload (removed elsewhere): then nothing is edited, and the Edit buttons work again.
  const editing = invoice.lines.some((line) => line.id === editingId) ? editingId : undefined;
  const [priceNote, setPriceNote] = useState<string | undefined>(undefined);
  // Set when a line was added: the focus goes back to the entry row once its fields are enabled again (a disabled field cannot take it).
  const refocus = useRef(false);
  const busy = change.pending;
  useEffect(() => {
    if (refocus.current && !busy) {
      refocus.current = false;
      document.getElementById("line-productId")?.focus();
    }
  });
  // The product whose price was asked last, and whether the user has typed a price since: a late answer for another product, or over a typed price, is not applied.
  const asked = useRef<string>("");
  const typedPrice = useRef(false);
  const rateOptions = [
    { value: "", label: "" },
    ...(rates.result.state === "done"
      ? rates.result.value.items.map((rate) => ({
          value: rate.id,
          label: `${rate.name} (${String(rate.ratePercent)} %)`,
        }))
      : []),
  ];
  // With exactly one tax rate there is nothing to choose: it is selected, and after a line is added the rate of that line stays for the next one.
  const onlyRate = rateOptions.length === 2 ? rateOptions[1]?.value : undefined;
  useEffect(() => {
    if (onlyRate !== undefined) {
      setValues((previous) =>
        previous.taxRateId === undefined || previous.taxRateId === ""
          ? { ...previous, taxRateId: onlyRate }
          : previous,
      );
    }
  }, [onlyRate]);
  const productOptions = [
    { value: "", label: "" },
    ...(products.result.state === "done"
      ? products.result.value.items.map((product) => ({ value: product.id, label: product.name }))
      : []),
  ];
  const choose = (name: string, value: string): void => {
    setValues((previous) => ({ ...previous, [name]: value }));
    if (name === "unitPrice") {
      typedPrice.current = true;
    }
    if (name === "productId") {
      asked.current = value;
      typedPrice.current = false;
      setPriceNote(undefined);
    }
    if (name === "productId" && value !== "") {
      // The backend says which price applies to the product on this invoice (the list of the customer's group, or none): it is offered; where one applies, the backend uses it whatever is typed (P4).
      void client
        .get("/api/v1/invoices/{invoiceId}/price", {
          path: { invoiceId: invoice.id },
          query: { productId: value },
        })
        .then((answer) => {
          if (asked.current !== value) {
            return;
          }
          const price = answer as { found: boolean; unitPrice: number | null };
          if (price.found && price.unitPrice !== null) {
            // What the user typed meanwhile stays in the field; the hint says that the price of the list replaces it.
            if (!typedPrice.current) {
              setValues((previous) => ({ ...previous, unitPrice: String(price.unitPrice) }));
            }
            setPriceNote(t("invoicing.lines.priceFromList"));
          } else {
            setPriceNote(t("invoicing.lines.noPrice"));
          }
        })
        .catch(() => {
          setPriceNote(undefined);
        });
    }
  };
  // A removed line is taken back by adding it again (it goes to the end of the list: the backend numbers the positions): the toast offers it for a few seconds.
  const restore = (line: InvoiceResponse["lines"][number]): void => {
    void change
      .run(
        async () => {
          // The version moved on with the removal (and maybe with other changes since): the current one is read first.
          const current = await client.get("/api/v1/invoices/{invoiceId}", {
            path: { invoiceId: invoice.id },
          });
          await client.post("/api/v1/invoices/{invoiceId}/lines", {
            path: { invoiceId: invoice.id },
            body: asLineBody({
              productId: line.productId,
              narration: line.narration,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              // A line without a unit price has a typed total, and no discount.
              lineTotal: line.unitPrice === null ? line.lineTotal : null,
              discountPercent: line.unitPrice === null ? null : line.discountPercent,
              taxRateId: line.taxRateId,
            }),
            // Its own key: this function lives in the toast, longer than the render that made it, and the key of the form may have been renewed by a line added meanwhile.
            headers: { "If-Match": ifMatch(current), "Idempotency-Key": crypto.randomUUID() },
          });
          return true;
        },
        { success: t("invoicing.lines.restored") },
      )
      .then((done) => {
        if (done !== undefined) {
          props.onChanged();
        }
      });
  };
  // A line with a price agreed in the source cannot be taken back (the agreement cannot be sent again): it asks first.
  const [removing, setRemoving] = useState<InvoiceResponse["lines"][number] | undefined>(undefined);
  const remove = (line: InvoiceResponse["lines"][number]): void => {
    void change
      .run(
        async () => {
          await client.delete("/api/v1/invoices/{invoiceId}/lines/{lineId}", {
            path: { invoiceId: invoice.id, lineId: line.id },
            headers: { "If-Match": ifMatch(invoice) },
          });
          return true;
        },
        {
          success: t("invoicing.lines.removed"),
          ...(line.agreedPrice
            ? {}
            : {
                undo: {
                  label: t("invoicing.lines.undo"),
                  run: () => {
                    restore(line);
                  },
                },
              }),
        },
      )
      .then((done) => {
        setRemoving(undefined);
        if (done !== undefined) {
          props.onChanged();
        }
      });
  };
  const specs: readonly FieldSpec[] = [
    {
      name: "productId",
      label: t("invoicing.field.product"),
      type: "select",
      options: productOptions,
      // With no product in the catalogue the empty list would look broken: it says where products are made, and that a line can be typed without one.
      help:
        products.result.state === "done" && products.result.value.items.length === 0
          ? t("invoicing.lines.noProducts")
          : undefined,
    },
    { name: "narration", label: t("invoicing.field.narration") },
    { name: "quantity", label: t("invoicing.field.quantity"), type: "decimal" },
    { name: "unitPrice", label: t("invoicing.field.unitPrice"), help: priceNote, type: "decimal" },
    { name: "taxRateId", label: t("invoicing.field.taxRate"), type: "select", options: rateOptions },
    { name: "discountPercent", label: t("invoicing.field.discount"), type: "decimal" },
  ];
  return (
    <Stack>
      <Heading level={3}>{t("invoicing.lines.title")}</Heading>
      {change.problem === undefined ? null : <ProblemAlert problem={change.problem} />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("invoicing.field.narration")}</TableHead>
            <TableHead>{t("invoicing.field.quantity")}</TableHead>
            <TableHead>{t("invoicing.field.unitPrice")}</TableHead>
            <TableHead>{t("invoicing.field.taxRate")}</TableHead>
            <TableHead>{t("invoicing.field.discount")}</TableHead>
            <TableHead>{t("invoicing.field.lineTotal")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoice.lines.map((line) =>
            line.id === editing ? (
              <EditLineRow
                key={line.id}
                invoice={invoice}
                lineId={line.id}
                rateOptions={rateOptions}
                onSaved={() => {
                  setEditingId(undefined);
                  props.onChanged();
                }}
                onCancel={() => {
                  setEditingId(undefined);
                }}
                onReload={props.onReload}
              />
            ) : (
              <TableRow key={line.id}>
                <TableCell>
                  {line.narration}
                  {line.agreedPrice ? (
                    <>
                      {" "}
                      <Badge variant="outline">{t("invoicing.lines.agreedPrice")}</Badge>
                    </>
                  ) : null}
                </TableCell>
                <TableCell>{number(line.quantity)}</TableCell>
                <TableCell>{money(line.unitPrice, invoice.currency)}</TableCell>
                <TableCell>{number(line.taxRatePercent)} %</TableCell>
                <TableCell>
                  {line.discountPercent
                    ? `${number(line.discountPercent)} % (${money(-line.discountAmount, invoice.currency)})`
                    : ""}
                </TableCell>
                <TableCell>{money(line.lineTotal, invoice.currency)}</TableCell>
                <TableCell>
                  <RowActions>
                    {props.draft && allowed ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={change.pending || editing !== undefined}
                        onClick={() => {
                          setEditingId(line.id);
                        }}
                      >
                        {t("invoicing.lines.edit")}
                      </Button>
                    ) : null}
                    {props.draft && allowed ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={change.pending}
                        onClick={() => {
                          if (line.agreedPrice) {
                            setRemoving(line);
                          } else {
                            remove(line);
                          }
                        }}
                      >
                        {t("invoicing.lines.remove")}
                      </Button>
                    ) : null}
                  </RowActions>
                </TableCell>
              </TableRow>
            ),
          )}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={removing !== undefined}
        title={t("invoicing.lines.removeAgreed.title")}
        confirmLabel={t("invoicing.lines.remove")}
        cancelLabel={t("invoicing.cancel")}
        destructive
        pending={change.pending}
        onConfirm={() => {
          if (removing !== undefined) {
            remove(removing);
          }
        }}
        onCancel={() => {
          setRemoving(undefined);
        }}
      >
        {t("invoicing.lines.removeAgreed.detail")}
      </ConfirmDialog>
      {props.draft ? (
        <Allowed permission="Invoicing.Invoices.Update">
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void change
                .run(
                  (key) =>
                    client.post("/api/v1/invoices/{invoiceId}/lines", {
                      path: { invoiceId: invoice.id },
                      body: asLineBody({
                        productId: (values.productId ?? "") || null,
                        narration: (values.narration ?? "").trim() || null,
                        quantity: numberOrNull(values.quantity),
                        unitPrice: numberOrNull(values.unitPrice),
                        lineTotal: null,
                        taxRateId: (values.taxRateId ?? "") || null,
                        discountPercent: numberOrNull(values.discountPercent),
                      }),
                      headers: { "If-Match": ifMatch(invoice), "Idempotency-Key": key },
                    }),
                  { create: true },
                )
                .then((saved) => {
                  if (saved !== undefined) {
                    setValues({ quantity: "1", taxRateId: values.taxRateId ?? "" });
                    setPriceNote(undefined);
                    props.onChanged();
                    // The next line is typed from where this one began: the entry row works like the last row of a grid (Tab across, Enter adds, focus back at the start).
                    refocus.current = true;
                  }
                });
            }}
          >
            <Stack>
              <Heading level={4}>{t("invoicing.lines.add")}</Heading>
              {/* The fields of a new line in columns (two from md, three from lg; rounding row C1), the button on the line of their controls; the labels stay, so the fields keep their names and their error messages. */}
              <Columns columns={{ md: 2, lg: 3 }} gap="md" align="start">
                <Fields
                  prefix="line"
                  specs={specs}
                  values={values}
                  errors={change.fields}
                  disabled={change.pending || !allowed}
                  onChange={choose}
                />
                <FieldAction inRowFrom="lg">
                  <Button type="submit" disabled={change.pending}>
                    {t("invoicing.lines.add")}
                  </Button>
                </FieldAction>
              </Columns>
            </Stack>
          </form>
        </Allowed>
      ) : null}
    </Stack>
  );
}

const lineNames = ["narration", "quantity", "unitPrice", "taxRateId", "discountPercent"] as const;

/**
 * The row of a line that is being changed in place: its cells are fields (a merge patch of only what changed is sent, with the invoice's version in `If-Match`), Enter saves and Escape cancels. A refused
 * change because the invoice changed meanwhile keeps what was typed (the row is keyed by the line, not the version) and offers loading the current version; the totals are read again by the invoice
 * after the save.
 */
function EditLineRow(props: {
  readonly invoice: InvoiceResponse;
  readonly lineId: string;
  readonly rateOptions: readonly { readonly value: string; readonly label: string }[];
  readonly onSaved: () => void;
  readonly onCancel: () => void;
  readonly onReload: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const change = useChange();
  const allowed = usePermission("Invoicing.Invoices.Update");
  const formId = useId();
  const first = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  const { invoice } = props;
  // After a refusal that names a field, focus goes to the first of them, as in the shared `Fields`: the message is not left to be found by hand.
  const firstInvalid = lineNames.find((name) => change.fields[name] !== undefined);
  useEffect(() => {
    if (firstInvalid !== undefined) {
      document.getElementById(`${formId}-${firstInvalid}`)?.focus();
    }
  }, [firstInvalid, formId]);
  const line = invoice.lines.find((item) => item.id === props.lineId);
  const original: Values = {
    narration: line?.narration ?? "",
    quantity: String(line?.quantity ?? ""),
    unitPrice: String(line?.unitPrice ?? ""),
    taxRateId: line?.taxRateId ?? "",
    discountPercent: line?.discountPercent ? String(line.discountPercent) : "",
  };
  const [edits, setEdits] = useState<Values>({});
  const values: Values = { ...original, ...edits };
  const changed = patchBody(values, original, lineNames);
  const set = (name: string) => (event: { readonly target: { readonly value: string } }) => {
    setEdits((previous) => ({ ...previous, [name]: event.target.value }));
  };
  const disabled = change.pending || !allowed;
  const cell = (
    name: (typeof lineNames)[number],
    label: string,
    numeric: boolean,
    hint?: string,
  ): ReactNode => {
    const error = change.fields[name];
    const id = `${formId}-${name}`;
    const common = {
      id,
      form: formId,
      "aria-label": label,
      "aria-invalid": error === undefined ? undefined : true,
      "aria-describedby": error === undefined ? undefined : `${id}-error`,
      disabled,
      value: values[name] ?? "",
      onChange: set(name),
    } as const;
    return (
      <TableCell valign="top">
        <Stack gap="xs">
          {name === "taxRateId" ? (
            <Select {...common}>
              {props.rateOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              {...common}
              ref={name === "narration" ? first : undefined}
              {...(numeric ? { inputMode: "decimal" as const, numeric: true } : {})}
            />
          )}
          {hint === undefined ? null : (
            <Text size="sm" tone="muted">
              {hint}
            </Text>
          )}
          {error === undefined ? null : (
            <Text id={`${id}-error`} size="sm" tone="destructive">
              {error}
            </Text>
          )}
        </Stack>
      </TableCell>
    );
  };
  return (
    <>
      <TableRow
        aria-label={t("invoicing.lines.edit")}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !change.pending) {
            event.preventDefault();
            event.stopPropagation();
            props.onCancel();
          } else if (
            event.key === "Enter" &&
            (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
          ) {
            // The fields are outside the form element (in the cells, tied to it by id): Enter saves the row explicitly rather than relying on the browser's implicit submission.
            event.preventDefault();
            form.current?.requestSubmit();
          }
        }}
      >
        {cell("narration", t("invoicing.field.narration"), false)}
        {cell("quantity", t("invoicing.field.quantity"), true)}
        {cell(
          "unitPrice",
          t("invoicing.field.unitPrice"),
          true,
          line?.agreedPrice ? t("invoicing.lines.agreedHint") : undefined,
        )}
        {cell("taxRateId", t("invoicing.field.taxRate"), false)}
        {cell("discountPercent", t("invoicing.field.discount"), true)}
        <TableCell numeric valign="top">
          {line === undefined ? null : money(line.lineTotal, invoice.currency)}
        </TableCell>
        <TableCell nowrap valign="top">
          <form
            ref={form}
            id={formId}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              // Enter saves too, so the guard of the disabled Save button is here as well: nothing changed, nothing is sent.
              if (!allowed || line === undefined || Object.keys(changed).length === 0) {
                return;
              }
              const body: Record<string, unknown> = { ...changed };
              if (changed.quantity !== undefined) {
                body.quantity = numberOrNull(changed.quantity ?? undefined);
              }
              if (changed.unitPrice !== undefined) {
                body.unitPrice = numberOrNull(changed.unitPrice ?? undefined);
              }
              if (changed.discountPercent !== undefined) {
                body.discountPercent = numberOrNull(changed.discountPercent ?? undefined);
              }
              void change
                .run(() =>
                  client.patch("/api/v1/invoices/{invoiceId}/lines/{lineId}", {
                    path: { invoiceId: invoice.id, lineId: line.id },
                    body: asLinePatch(body),
                    headers: { "If-Match": ifMatch(invoice) },
                  }),
                )
                .then((saved) => {
                  if (saved !== undefined) {
                    props.onSaved();
                  }
                });
            }}
          >
            <RowActions>
              <Button type="submit" size="sm" disabled={disabled || Object.keys(changed).length === 0}>
                {t("invoicing.save")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={change.pending}
                onClick={props.onCancel}
              >
                {t("invoicing.cancel")}
              </Button>
            </RowActions>
          </form>
        </TableCell>
      </TableRow>
      {change.stale || change.problem !== undefined ? (
        <TableRow>
          <TableCell colSpan={7}>
            <Stack gap="sm">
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
                <ProblemAlert problem={change.problem} />
              )}
            </Stack>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

/** The totals: for a draft those the backend computes now from the lines (the preview, read again after every change), for a confirmed invoice the stored ones. Nothing is added up here. */
function Totals(props: {
  readonly invoice: InvoiceResponse;
  readonly draft: boolean;
  readonly preview: InvoicePreviewResponse | undefined;
  readonly money: ReturnType<typeof useMoney>;
}): ReactNode {
  const t = useT();
  const date = useDate();
  const number = useNumber();
  const { invoice, money } = props;
  const totals = props.draft
    ? props.preview
    : {
        totalLines: invoice.totalLines,
        grandTotal: invoice.grandTotal,
        vatRows: invoice.vatRows,
        subtotal: invoice.subtotal,
      };
  if (totals === undefined) {
    return <Spinner label={t("shell.loading")} />;
  }
  return (
    <Panel data-testid="totals" aria-label={t("invoicing.totals.title")}>
      <Heading level={3}>{t("invoicing.totals.title")}</Heading>
      <DetailList gap="xs" size="base">
        {invoice.discountPercent ? (
          <>
            <Detail look="row" label={t("invoicing.field.subtotal")}>
              {money(totals.subtotal, invoice.currency)}
            </Detail>
            {totals.vatRows.map((row) => (
              <Detail
                key={row.ratePercent}
                look="row"
                label={t("invoicing.totals.discountRow", {
                  percent: number(invoice.discountPercent),
                  rate: number(row.ratePercent),
                })}
              >
                {money(row.discount === 0 ? 0 : -row.discount, invoice.currency)}
              </Detail>
            ))}
          </>
        ) : null}
        <Detail look="row" label={t("invoicing.field.totalLines")}>
          {money(totals.totalLines, invoice.currency)}
        </Detail>
        {totals.vatRows.map((row) => (
          <Detail
            key={row.ratePercent}
            look="row"
            label={t("invoicing.totals.vatRow", {
              rate: row.ratePercent,
              base: money(row.base, invoice.currency),
            })}
          >
            {money(row.vat, invoice.currency)}
          </Detail>
        ))}
        <Detail look="total" label={t("invoicing.field.grandTotal")}>
          {money(totals.grandTotal, invoice.currency)}
        </Detail>
        {!props.draft && invoice.creditedTotal ? (
          <Detail look="row" label={t("invoicing.field.creditedTotal")}>
            {money(invoice.creditedTotal, invoice.currency)}
          </Detail>
        ) : null}
        {invoice.dueDate === "" ? null : (
          <Detail look="row" label={t("invoicing.field.dueDate")}>
            {date(invoice.dueDate)}
          </Detail>
        )}
        {invoice.paymentState === null ? null : (
          <Detail look="row" label={t("invoicing.field.paymentState")}>
            {paymentStateLabel(t, invoice.paymentState)}
            {invoice.paidAmount === null ? "" : ` (${money(invoice.paidAmount, invoice.currency)})`}
          </Detail>
        )}
        {props.draft || invoice.outstanding === null ? null : (
          <Detail look="row" label={t("invoicing.field.outstanding")}>
            {money(invoice.outstanding, invoice.currency)}
          </Detail>
        )}
        {props.draft || invoice.amountDue === null ? null : (
          <Detail look="row" label={t("invoicing.field.amountDue")}>
            {money(invoice.amountDue, invoice.currency)}
          </Detail>
        )}
        {props.draft || invoice.nextDueDate === null ? null : (
          <Detail look="row" label={t("invoicing.field.nextDueDate")}>
            {date(invoice.nextDueDate)}
          </Detail>
        )}
      </DetailList>
    </Panel>
  );
}

function Actions(props: {
  readonly invoice: InvoiceResponse;
  readonly customer: string;
  readonly onChanged: () => void;
  readonly onOpen: (id: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const change = useChange();
  const { invoice } = props;
  const draft = invoice.status === "draft";
  const [printed, setPrinted] = useState<string | undefined>(undefined);
  const [blocked, setBlocked] = useState<string | undefined>(undefined);
  // Confirming takes a legal number and deleting removes the draft for good: both ask first, and the question says what will happen.
  const [asking, setAsking] = useState<"confirm" | "delete" | undefined>(undefined);
  const confirmInvoice = (): void => {
    void change
      .run(
        (key) =>
          client.post("/api/v1/invoices/{invoiceId}/confirm", {
            path: { invoiceId: invoice.id },
            headers: { "If-Match": ifMatch(invoice), "Idempotency-Key": key },
          }),
        { create: true, success: t("invoicing.toast.confirmed") },
      )
      .then((done) => {
        setAsking(undefined);
        if (done !== undefined) {
          props.onChanged();
        }
      });
  };
  const deleteDraft = (): void => {
    void change
      .run(
        async () => {
          await client.delete("/api/v1/invoices/{invoiceId}", {
            path: { invoiceId: invoice.id },
            headers: { "If-Match": ifMatch(invoice) },
          });
          return true;
        },
        { success: t("invoicing.toast.deleted") },
      )
      .then((done) => {
        setAsking(undefined);
        if (done !== undefined) {
          props.onClose();
        }
      });
  };
  return (
    <>
      {change.problem === undefined ? null : <ProblemAlert problem={change.problem} />}
      {printed === undefined ? null : (
        <Alert>
          <AlertTitle>{t("invoicing.print.ready")}</AlertTitle>
          <AlertDescription>{t("invoicing.print.detail")}</AlertDescription>
          {blocked === undefined ? null : (
            <AlertDescription>
              <Link inline href={blocked} target="_blank" rel="noopener noreferrer">
                {t("invoicing.print.open")}
              </Link>
            </AlertDescription>
          )}
        </Alert>
      )}
      <Stack direction="horizontal" gap="md" align="center" wrap>
        {draft ? (
          <>
            <Allowed permission="Invoicing.Invoices.Confirm">
              <Button
                disabled={change.pending || invoice.lines.length === 0}
                onClick={() => {
                  setAsking("confirm");
                }}
              >
                {t("invoicing.actions.confirm")}
              </Button>
            </Allowed>
            <Allowed permission="Invoicing.Invoices.Delete">
              <Button
                variant="destructive"
                disabled={change.pending}
                onClick={() => {
                  setAsking("delete");
                }}
              >
                {t("invoicing.actions.delete")}
              </Button>
            </Allowed>
            {invoice.lines.length === 0 ? (
              <Text size="base" tone="muted">
                {t("invoicing.actions.confirmHint")}
              </Text>
            ) : null}
          </>
        ) : (
          <Allowed permission="Invoicing.Invoices.Read">
            <Button
              disabled={change.pending}
              onClick={() => {
                // The tab is opened here, in the click (a browser may refuse a window that is opened after a request), and pointed at the link when it arrives; it gets no reference to this page (`opener` is cleared). The request for the page carries the address of this application as its Referer (checked in a real browser: a tab that is opened empty and pointed at a URL does), which is told to the API that this application talks to anyway; what must not travel is the secret of the link, and the page it opens sends nothing on (no resources, `Referrer-Policy: no-referrer`).
                const tab = window.open("", "_blank");
                if (tab !== null) {
                  tab.opener = null;
                }
                void change
                  .run(
                    () =>
                      client.post("/api/v1/invoices/{invoiceId}/print-link", {
                        path: { invoiceId: invoice.id },
                      }),
                    // Asking for a print link is not a change to announce.
                    { success: null },
                  )
                  .then((link) => {
                    if (link === undefined) {
                      tab?.close();
                      return;
                    }
                    setPrinted(link.url);
                    if (tab === null) {
                      // The browser did not give a tab: the link is shown so that the user can open it.
                      setBlocked(link.url);
                    } else {
                      tab.location.href = link.url;
                    }
                  });
              }}
            >
              {t("invoicing.actions.print")}
            </Button>
          </Allowed>
        )}
        <Allowed permission="Invoicing.Invoices.Create">
          <Button
            variant="outline"
            disabled={change.pending}
            onClick={() => {
              void change
                .run(
                  (key) =>
                    client.post("/api/v1/invoices/{invoiceId}/duplicate", {
                      path: { invoiceId: invoice.id },
                      headers: { "Idempotency-Key": key },
                    }),
                  { create: true },
                )
                .then((copy) => {
                  if (copy !== undefined) {
                    props.onChanged();
                    props.onOpen(copy.id);
                  }
                });
            }}
          >
            {t("invoicing.actions.duplicate")}
          </Button>
        </Allowed>
      </Stack>
      <ConfirmDialog
        open={asking === "confirm"}
        title={t("invoicing.confirm.title")}
        confirmLabel={t("invoicing.confirm.action")}
        cancelLabel={t("invoicing.cancel")}
        pending={change.pending}
        onConfirm={confirmInvoice}
        onCancel={() => {
          setAsking(undefined);
        }}
      >
        {t("invoicing.confirm.detail", { customer: props.customer, lines: invoice.lines.length })}
      </ConfirmDialog>
      <ConfirmDialog
        open={asking === "delete"}
        title={t("invoicing.delete.title")}
        confirmLabel={t("invoicing.delete.action")}
        cancelLabel={t("invoicing.cancel")}
        destructive
        pending={change.pending}
        onConfirm={deleteDraft}
        onCancel={() => {
          setAsking(undefined);
        }}
      >
        {t("invoicing.delete.detail", { customer: props.customer })}
      </ConfirmDialog>
    </>
  );
}
