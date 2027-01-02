import { useState } from "react";
import type { ReactNode } from "react";
import { ifMatch } from "@eolent/api-client";
import { Allowed, usePermission } from "@eolent/core/react";
import { ProblemAlert, useDate, useT } from "@eolent/shell";
import { useChange, useResource } from "@eolent/shell/data";
import {
  Aside,
  Badge,
  Button,
  Columns,
  ConfirmDialog,
  Detail,
  DetailList,
  Heading,
  Panel,
  Section,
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
import { InvoiceCreditNotes } from "./invoice-credit-notes.tsx";
import { usePrintLink } from "./print.tsx";
import { CreditWarning } from "./credit-warning.tsx";
import { localDay } from "./dates.ts";
import { DraftEditor } from "./draft-editor.tsx";
import { Instalments } from "./instalments.tsx";
import { paymentMethodOptions } from "./types.ts";
import type { InvoicePreviewResponse, InvoiceResponse } from "./types.ts";

/** The editor of one invoice: a draft is changed (header and lines, saved together) with the totals the backend computes of what is typed, confirmed (it takes its number) and printed through a print link; a confirmed invoice is read only. */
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
  const allowed = usePermission("Invoicing.Invoices.Update");
  const editable = draft && allowed;
  // A draft with input that is not saved cannot be confirmed: the number would go to the invoice without it.
  const [unsaved, setUnsaved] = useState(false);
  const body = (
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
        <DraftEditor
          invoice={invoice}
          saved={previewed}
          onSaved={props.onChanged}
          onReload={props.onReload}
          onUnsaved={setUnsaved}
        />
      ) : (
        <ReadOnlyHeader invoice={invoice} />
      )}
      {editable ? null : <Lines invoice={invoice} />}
      {draft ? null : <InvoiceCreditNotes invoice={invoice} />}
      <Instalments
        invoice={invoice}
        grandTotal={draft ? previewed?.grandTotal : (invoice.grandTotal ?? undefined)}
        onChanged={props.onChanged}
        onReload={props.onReload}
      />
    </Stack>
  );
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
          unsaved={unsaved}
          onChanged={props.onChanged}
          onOpen={props.onOpen}
          onClose={props.onClose}
        />
      }
    >
      {editable ? (
        // The totals of a draft being edited are under its lines, of what is typed.
        <>
          {preview.result.state === "failed" ? (
            <ProblemAlert problem={preview.result.problem} onRetry={preview.reload} />
          ) : null}
          {body}
        </>
      ) : (
        <Columns aside="lg" gap="xl">
          {body}
          {/* The summary stays in view beside the lines on a wide window, and follows them on a narrow one. */}
          <Aside sticky="lg">
            {draft && preview.result.state === "failed" ? (
              <ProblemAlert problem={preview.result.problem} onRetry={preview.reload} />
            ) : (
              <Totals invoice={invoice} draft={draft} preview={previewed} money={money} />
            )}
          </Aside>
        </Columns>
      )}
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

/** The lines of an invoice as they are: a confirmed invoice, or a draft of who may not change it. */
function Lines(props: { readonly invoice: InvoiceResponse }): ReactNode {
  const t = useT();
  const money = useMoney();
  const number = useNumber();
  const { invoice } = props;
  return (
    <Stack>
      <Heading level={3}>{t("invoicing.lines.title")}</Heading>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("invoicing.field.narration")}</TableHead>
            <TableHead>{t("invoicing.field.quantity")}</TableHead>
            <TableHead>{t("invoicing.field.unitPrice")}</TableHead>
            <TableHead>{t("invoicing.field.taxRate")}</TableHead>
            <TableHead>{t("invoicing.field.discount")}</TableHead>
            <TableHead>{t("invoicing.field.lineTotal")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoice.lines.map((line) => (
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
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Stack>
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
  readonly unsaved: boolean;
  readonly onChanged: () => void;
  readonly onOpen: (id: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const change = useChange();
  const { invoice } = props;
  const draft = invoice.status === "draft";
  const printing = usePrintLink(change, () =>
    client.post("/api/v1/invoices/{invoiceId}/print-link", { path: { invoiceId: invoice.id } }),
  );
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
      {printing.notice}
      <Stack direction="horizontal" gap="md" align="center" wrap>
        {draft ? (
          <>
            <Allowed permission="Invoicing.Invoices.Confirm">
              <Button
                disabled={change.pending || props.unsaved || invoice.lines.length === 0}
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
            {props.unsaved ? (
              <Text size="base" tone="muted">
                {t("invoicing.actions.saveFirst")}
              </Text>
            ) : invoice.lines.length === 0 ? (
              <Text size="base" tone="muted">
                {t("invoicing.actions.confirmHint")}
              </Text>
            ) : null}
          </>
        ) : (
          <Allowed permission="Invoicing.Invoices.Read">
            <Button disabled={change.pending} onClick={printing.print}>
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
