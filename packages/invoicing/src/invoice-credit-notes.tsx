import { useState } from "react";
import type { ReactNode } from "react";
import { Allowed, usePermission } from "@eolent/core/react";
import { ProblemAlert, RecordLink, useT } from "@eolent/shell";
import { useChange, useResource } from "@eolent/shell/data";
import { Fields, FormActions } from "@eolent/shell/forms";
import type { FieldSpec, Values } from "@eolent/shell/forms";
import { Alert, AlertDescription, Button, Dialog, Heading, Stack, Text } from "@eolent/ui";
import { useClient } from "./client.tsx";
import { CreditLinesFields, creditLines, nothingChosen } from "./credit-lines.tsx";
import { localDay } from "./dates.ts";
import { useMoney } from "./money.ts";
import type { InvoiceResponse } from "./types.ts";

/** The credit notes of a confirmed invoice, and making one (PRD CN1 to CN3): of everything that remains, or of chosen lines and amounts. */
export function InvoiceCreditNotes(props: { readonly invoice: InvoiceResponse }): ReactNode {
  const t = useT();
  const read = usePermission("Invoicing.CreditNotes.Read");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | undefined>(undefined);
  const { invoice } = props;
  return (
    <>
      {read ? <Existing key={created ?? ""} invoice={invoice} /> : null}
      {created === undefined ? null : (
        <Alert>
          <AlertDescription>{t("invoicing.creditNote.created")}</AlertDescription>
          {read ? (
            <AlertDescription>
              <RecordLink base="/credit-notes" id={created}>
                {t("invoicing.creditNote.open")}
              </RecordLink>
            </AlertDescription>
          ) : null}
        </Alert>
      )}
      {/* Only an invoice that charged something can be credited (CN2). */}
      {(invoice.grandTotal ?? 0) > 0 ? (
        <Allowed permission="Invoicing.CreditNotes.Create">
          <Stack direction="horizontal">
            <Button
              variant="outline"
              onClick={() => {
                setCreating(true);
              }}
            >
              {t("invoicing.creditNote.make")}
            </Button>
          </Stack>
          <Dialog
            open={creating}
            title={t("invoicing.creditNote.make")}
            onClose={() => {
              setCreating(false);
            }}
          >
            {creating ? (
              <NewCreditNote
                invoice={invoice}
                onCreated={(id) => {
                  setCreating(false);
                  setCreated(id);
                }}
                onCancel={() => {
                  setCreating(false);
                }}
              />
            ) : null}
          </Dialog>
        </Allowed>
      ) : null}
    </>
  );
}

function Existing(props: { readonly invoice: InvoiceResponse }): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const { invoice } = props;
  const { result, reload } = useResource(
    (signal) =>
      client.get("/api/v1/credit-notes", {
        query: { limit: 100 },
        filter: { correctedInvoiceId: invoice.id },
        signal,
      }),
    [client, invoice.id],
  );
  if (result.state === "failed") {
    return <ProblemAlert problem={result.problem} onRetry={reload} />;
  }
  if (result.state === "loading" || result.value.items.length === 0) {
    return null;
  }
  return (
    <Stack gap="xs">
      <Heading level={3}>{t("invoicing.creditNote.ofInvoice")}</Heading>
      {result.value.items.map((note) => (
        <Stack key={note.id} direction="horizontal" gap="md" align="center">
          <RecordLink base="/credit-notes" id={note.id}>
            {note.documentNumber ?? t("invoicing.invoices.draftNumber")}
          </RecordLink>
          <Text as="span" size="sm">
            {money(note.grandTotal, note.currency)}
          </Text>
        </Stack>
      ))}
      {/* One page is shown; there may be more, since an amount at a rate can be small (CN3, CN5). */}
      {result.value.nextCursor === null ? null : (
        <Text size="sm" tone="muted">
          {t("invoicing.creditNote.more", { count: result.value.items.length })}
        </Text>
      )}
    </Stack>
  );
}

function NewCreditNote(props: {
  readonly invoice: InvoiceResponse;
  readonly onCreated: (id: string) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const change = useChange();
  const { invoice } = props;
  // The tax point date is never defaulted (CN1): the day the reason arose is the person's to say.
  const [values, setValues] = useState<Values>(() => ({ issueDate: localDay(), mode: "all" }));
  const [choice, setChoice] = useState(nothingChosen);
  const chosen = values.mode === "chosen";
  const lines = creditLines(choice);
  const empty = chosen && lines.length === 0;
  const specs: readonly FieldSpec[] = [
    { name: "taxPointDate", label: t("invoicing.field.taxPointDate"), type: "date", required: true },
    { name: "issueDate", label: t("invoicing.field.issueDate"), type: "date" },
    { name: "reason", label: t("invoicing.field.reason"), type: "textarea" },
    { name: "note", label: t("invoicing.field.note"), type: "textarea" },
    {
      name: "mode",
      label: t("invoicing.creditNote.mode"),
      type: "select",
      options: [
        { value: "all", label: t("invoicing.creditNote.modeAll") },
        { value: "chosen", label: t("invoicing.creditNote.modeChosen") },
      ],
    },
  ];
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (empty) {
          return;
        }
        void change
          .run(
            (key) =>
              client.post("/api/v1/invoices/{invoiceId}/credit-notes", {
                path: { invoiceId: invoice.id },
                body: {
                  taxPointDate: (values.taxPointDate ?? "") || null,
                  issueDate: (values.issueDate ?? "") || null,
                  reason: (values.reason ?? "").trim() || null,
                  note: (values.note ?? "").trim() || null,
                  lines: chosen ? lines : null,
                },
                headers: { "Idempotency-Key": key },
              }),
            { create: true },
          )
          .then((note) => {
            if (note !== undefined) {
              props.onCreated(note.id);
            }
          });
      }}
    >
      <Stack>
        <Fields
          prefix="new-credit-note"
          specs={specs}
          values={values}
          errors={change.fields}
          disabled={change.pending}
          onChange={(name, value) => {
            setValues((previous) => ({ ...previous, [name]: value }));
          }}
        />
        {chosen ? (
          <CreditLinesFields
            invoice={invoice}
            value={choice}
            onChange={setChoice}
            disabled={change.pending}
          />
        ) : null}
        {empty ? (
          <Text size="sm" tone="muted">
            {t("invoicing.creditNote.nothingChosen")}
          </Text>
        ) : null}
        {change.problem === undefined ? null : <ProblemAlert problem={change.problem} />}
        <FormActions>
          <Button type="button" variant="outline" onClick={props.onCancel}>
            {t("invoicing.cancel")}
          </Button>
          <Button type="submit" disabled={change.pending || empty}>
            {t("invoicing.create")}
          </Button>
        </FormActions>
      </Stack>
    </form>
  );
}
