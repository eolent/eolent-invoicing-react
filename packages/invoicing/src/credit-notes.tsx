import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ifMatch } from "@eolent/api-client";
import { Allowed, usePermission } from "@eolent/core/react";
import {
  ProblemAlert,
  RecordLink,
  useDate,
  useGridQuery,
  useSearchState,
  useSelectedRecord,
  useT,
  useUnsavedChanges,
} from "@eolent/shell";
import { useChange, useList, useResource } from "@eolent/shell/data";
import { Fields, StaleNotice, patchBody } from "@eolent/shell/forms";
import type { FieldSpec, Values } from "@eolent/shell/forms";
import {
  Badge,
  Button,
  ConfirmDialog,
  DataGrid,
  Detail,
  DetailList,
  EmptyState,
  Heading,
  Input,
  Label,
  LoadMore,
  Page,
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
  Toolbar,
} from "@eolent/ui";
import type { DataGridLabels, GridColumn } from "@eolent/ui";
import type { InvoicingFilterableProperties } from "./api.ts";
import { useClient } from "./client.tsx";
import { CreditLinesFields, choiceOf, creditLines } from "./credit-lines.tsx";
import type { CreditChoice } from "./credit-lines.tsx";
import { correctedNumber, useCustomerNames } from "./kept.ts";
import { useMoney, useNumber } from "./money.ts";
import { usePrintLink } from "./print.tsx";
import type { CreditNoteResponse } from "./types.ts";

// The backend lists credit notes newest first and takes no other order.
const filterable: readonly InvoicingFilterableProperties["/api/v1/credit-notes"][] = ["status"];

const statusKey = (status: string): string =>
  status === "confirmed" ? "invoicing.creditNote.statusConfirmed" : "invoicing.status.draft";

/** The credit notes (PRD CN1 to CN12): a filtered list and the selected one, a draft to change and confirm, or a confirmed one to read and print. A new one is made from its invoice. */
export function CreditNotesPage(): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const date = useDate();
  const [{ q, from, to }, setSearch] = useSearchState({ q: "", from: "", to: "" });
  const grid = useGridQuery<never, InvoicingFilterableProperties["/api/v1/credit-notes"]>({
    sortable: [],
    filterable,
  });
  const [selected, setSelected] = useSelectedRecord("/credit-notes");
  const list = useList(
    (cursor, signal) =>
      client.get("/api/v1/credit-notes", {
        query: {
          limit: 25,
          ...(cursor === undefined ? {} : { cursor }),
          ...(q.trim() === "" ? {} : { q: q.trim() }),
        },
        filter: {
          ...grid.apiFilter,
          ...(from === "" ? {} : { issuedFrom: from }),
          ...(to === "" ? {} : { issuedTo: to }),
        },
        signal,
      }),
    [client, q, from, to, grid.key],
  );
  const customerName = useCustomerNames(list.items);
  const filtered = q.trim() !== "" || from !== "" || to !== "" || grid.filtered;
  // A new cell function would remount its cells: they read what was loaded since through a ref.
  const latest = useRef({ customerName, money, setSelected });
  latest.current = { customerName, money, setSelected };
  const columns = useMemo<readonly GridColumn<CreditNoteResponse>[]>(
    () => [
      {
        id: "documentNumber",
        header: t("invoicing.field.number"),
        hideable: false,
        cell: (note) => (
          <RecordLink
            base="/credit-notes"
            id={note.id}
            variant="ghost"
            size="sm"
            onSelect={() => {
              latest.current.setSelected(note.id);
            }}
          >
            {note.documentNumber ?? t("invoicing.invoices.draftNumber")}
          </RecordLink>
        ),
      },
      {
        id: "correctedDocumentNumber",
        header: t("invoicing.field.correctedInvoice"),
        cell: correctedNumber,
      },
      {
        id: "customerCompanyId",
        header: t("invoicing.field.customer"),
        cell: (note) => latest.current.customerName(note),
      },
      { id: "issueDate", header: t("invoicing.field.issueDate"), cell: (note) => date(note.issueDate) },
      {
        id: "status",
        header: t("invoicing.field.status"),
        filter: {
          kind: "select",
          options: [
            { value: "draft", label: t("invoicing.status.draft") },
            { value: "confirmed", label: t("invoicing.creditNote.statusConfirmed") },
          ],
        },
        cell: (note) => (
          <Badge variant={note.status === "confirmed" ? "default" : "secondary"}>
            {t(statusKey(note.status))}
          </Badge>
        ),
      },
      {
        id: "grandTotal",
        header: t("invoicing.field.grandTotal"),
        cell: (note) => latest.current.money(note.grandTotal, note.currency),
      },
    ],
    [t, date],
  );
  const labels = useMemo<DataGridLabels>(
    () => ({
      filterBy: (header: string) => t("invoicing.grid.filterBy", { header }),
      from: (header: string) => t("invoicing.grid.from", { header }),
      to: (header: string) => t("invoicing.grid.to", { header }),
      any: t("invoicing.grid.any"),
      columns: t("invoicing.grid.columns"),
      loading: t("shell.loading"),
    }),
    [t],
  );
  return (
    <Page
      title={t("invoicing.creditNote.title")}
      detail={
        selected === undefined ? null : (
          <CreditNote
            key={selected}
            id={selected}
            onChanged={list.reload}
            onClose={() => {
              setSelected(undefined);
              list.reload();
            }}
          />
        )
      }
    >
      <Toolbar>
        <Input
          aria-label={t("invoicing.invoices.search")}
          placeholder={t("invoicing.invoices.search")}
          maxWidth="sm"
          value={q}
          onChange={(event) => {
            setSearch({ q: event.target.value });
          }}
        />
        <Stack gap="xs">
          <Label htmlFor="credit-notes-from">{t("invoicing.invoices.issuedFrom")}</Label>
          <Input
            id="credit-notes-from"
            type="date"
            maxWidth="xs"
            value={from}
            onChange={(event) => {
              setSearch({ from: event.target.value });
            }}
          />
        </Stack>
        <Stack gap="xs">
          <Label htmlFor="credit-notes-to">{t("invoicing.invoices.issuedTo")}</Label>
          <Input
            id="credit-notes-to"
            type="date"
            maxWidth="xs"
            value={to}
            onChange={(event) => {
              setSearch({ to: event.target.value });
            }}
          />
        </Stack>
        {filtered ? (
          <Button
            variant="ghost"
            onClick={() => {
              setSearch({ q: "", from: "", to: "" });
              grid.clear();
            }}
          >
            {t("invoicing.filter.clear")}
          </Button>
        ) : null}
      </Toolbar>
      {list.problem === undefined ? null : <ProblemAlert problem={list.problem} onRetry={list.reload} />}
      <DataGrid
        columns={columns}
        rows={list.items}
        getRowId={(note) => note.id}
        labels={labels}
        filters={grid.filters}
        onFiltersChange={grid.onFiltersChange}
        selectedId={selected}
        loading={list.loading}
        empty={
          list.problem === undefined ? (
            <EmptyState>{t(filtered ? "invoicing.empty" : "invoicing.creditNote.none")}</EmptyState>
          ) : undefined
        }
      />
      <LoadMore
        hasMore={list.hasMore}
        loading={list.loading}
        onMore={list.more}
        label={t("invoicing.more")}
        loadingLabel={t("shell.loading")}
      />
    </Page>
  );
}

function CreditNote(props: {
  readonly id: string;
  readonly onChanged: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const { result, reload } = useResource(
    (signal) =>
      client.get("/api/v1/credit-notes/{creditNoteId}", { path: { creditNoteId: props.id }, signal }),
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
      note={result.value}
      onReload={reload}
      onChanged={() => {
        reload();
        props.onChanged();
      }}
      onClose={props.onClose}
    />
  );
}

function Loaded(props: {
  readonly note: CreditNoteResponse;
  readonly onReload: () => void;
  readonly onChanged: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useT();
  const date = useDate();
  const money = useMoney();
  const number = useNumber();
  const allowed = usePermission("Invoicing.CreditNotes.Update");
  const readsInvoices = usePermission("Invoicing.Invoices.Read");
  const { note } = props;
  const draft = note.status === "draft";
  const customer = useCustomerNames([note])(note);
  const corrected = correctedNumber(note);
  const rows = (
    [
      ["invoicing.field.issueDate", date(note.issueDate)],
      ["invoicing.field.taxPointDate", date(note.taxPointDate)],
      ["invoicing.field.reason", note.reason ?? ""],
      ["invoicing.field.note", note.note ?? ""],
    ] as const
  ).filter(([, value]) => value !== "");
  return (
    <Section
      title={
        <>
          {note.documentNumber ?? t("invoicing.invoices.draftNumber")}{" "}
          <Badge variant={draft ? "secondary" : "default"}>{t(statusKey(note.status))}</Badge>
        </>
      }
      actions={
        <Button variant="outline" size="sm" onClick={props.onClose}>
          {t("invoicing.close")}
        </Button>
      }
      footer={<Actions note={note} onChanged={props.onChanged} onClose={props.onClose} />}
    >
      <Stack gap="xl">
        <Stack gap="xs">
          <Text size="base" tone="muted">
            {customer}
          </Text>
          {note.snapshot?.completedLater ? (
            <Text size="sm" tone="muted">
              {t("invoicing.document.completedLater")}
            </Text>
          ) : null}
          <Text size="sm">
            {t("invoicing.field.correctedInvoice")}:{" "}
            {readsInvoices ? (
              <RecordLink base="/invoices" id={note.correctedInvoiceId}>
                {corrected}
              </RecordLink>
            ) : (
              corrected
            )}
          </Text>
        </Stack>
        {draft && allowed ? (
          // The credit note around it is keyed by the record, so what was typed stays when the draft changes elsewhere, until the person loads it.
          <DraftForm note={note} onSaved={props.onChanged} onReload={props.onReload} />
        ) : (
          <DetailList columns={{ base: 2 }} gap="xl" rowGap="xs" size="base">
            {rows.map(([label, value]) => (
              <Detail key={label} look="plain" label={t(label)}>
                {value}
              </Detail>
            ))}
          </DetailList>
        )}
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
              {note.lines.map((line) => (
                <TableRow key={line.id}>
                  <TableCell>{line.narration}</TableCell>
                  {/* An amount at a rate has no quantity to show. */}
                  <TableCell>{line.invoiceLineId === null ? "" : number(line.quantity)}</TableCell>
                  <TableCell>{money(line.unitPrice, note.currency)}</TableCell>
                  <TableCell>{number(line.taxRatePercent)} %</TableCell>
                  <TableCell>{line.discountPercent ? `${number(line.discountPercent)} %` : ""}</TableCell>
                  <TableCell>{money(line.lineTotal, note.currency)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Stack>
        <Totals note={note} />
      </Stack>
    </Section>
  );
}

/** The totals as the backend computed them: for a draft what a confirmation now would store. Amounts are differences, so they are negative (CN8). */
function Totals(props: { readonly note: CreditNoteResponse }): ReactNode {
  const t = useT();
  const money = useMoney();
  const number = useNumber();
  const { note } = props;
  return (
    <Panel data-testid="totals" aria-label={t("invoicing.totals.title")}>
      <Heading level={3}>{t("invoicing.totals.title")}</Heading>
      <DetailList gap="xs" size="base">
        {note.discountPercent
          ? note.vatRows.map((row) => (
              <Detail
                key={`discount-${String(row.ratePercent)}`}
                look="row"
                label={t("invoicing.totals.discountRow", {
                  percent: number(note.discountPercent),
                  rate: number(row.ratePercent),
                })}
              >
                {money(row.discount === 0 ? 0 : -row.discount, note.currency)}
              </Detail>
            ))
          : null}
        <Detail look="row" label={t("invoicing.field.totalLines")}>
          {money(note.totalLines, note.currency)}
        </Detail>
        {note.vatRows.map((row) => (
          <Detail
            key={row.ratePercent}
            look="row"
            label={t("invoicing.totals.vatRow", {
              rate: row.ratePercent,
              base: money(row.base, note.currency),
            })}
          >
            {money(row.vat, note.currency)}
          </Detail>
        ))}
        <Detail look="total" label={t("invoicing.field.grandTotal")}>
          {money(note.grandTotal, note.currency)}
        </Detail>
      </DetailList>
    </Panel>
  );
}

const headerNames = ["issueDate", "taxPointDate", "reason", "note"] as const;

function DraftForm(props: {
  readonly note: CreditNoteResponse;
  readonly onSaved: () => void;
  readonly onReload: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const change = useChange();
  const { note } = props;
  const original: Values = {
    issueDate: note.issueDate,
    taxPointDate: note.taxPointDate,
    reason: note.reason ?? "",
    note: note.note ?? "",
  };
  const [edits, setEdits] = useState<Values>({});
  // Undefined while the lines are not being changed: then they are not sent.
  const [choice, setChoice] = useState<CreditChoice | undefined>(undefined);
  const values: Values = { ...original, ...edits };
  const changed = patchBody(values, original, headerNames);
  const lines = choice === undefined ? undefined : creditLines(choice);
  const empty = lines?.length === 0;
  const hasChanges = Object.keys(changed).length > 0 || lines !== undefined;
  useUnsavedChanges(hasChanges);
  const specs: readonly FieldSpec[] = [
    { name: "issueDate", label: t("invoicing.field.issueDate"), type: "date" },
    { name: "taxPointDate", label: t("invoicing.field.taxPointDate"), type: "date" },
    { name: "reason", label: t("invoicing.field.reason"), type: "textarea" },
    { name: "note", label: t("invoicing.field.note"), type: "textarea" },
  ];
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!hasChanges || empty) {
          return;
        }
        void change
          .run(() =>
            client.patch("/api/v1/credit-notes/{creditNoteId}", {
              path: { creditNoteId: note.id },
              body: { ...changed, ...(lines === undefined ? {} : { lines }) },
              headers: { "If-Match": ifMatch(note) },
            }),
          )
          .then((saved) => {
            if (saved !== undefined) {
              setEdits({});
              setChoice(undefined);
              props.onSaved();
            }
          });
      }}
    >
      <Stack>
        <Fields
          prefix="credit-note"
          columns={2}
          specs={specs}
          values={values}
          errors={change.fields}
          disabled={change.pending}
          onChange={(name, value) => {
            setEdits((previous) => ({ ...previous, [name]: value }));
          }}
        />
        {choice === undefined ? (
          <Stack direction="horizontal">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setChoice(choiceOf(note));
              }}
            >
              {t("invoicing.creditNote.change")}
            </Button>
          </Stack>
        ) : (
          <ChangeLines
            invoiceId={note.correctedInvoiceId}
            value={choice}
            onChange={setChoice}
            onKeep={() => {
              setChoice(undefined);
            }}
            disabled={change.pending}
          />
        )}
        {empty ? (
          <Text size="sm" tone="muted">
            {t("invoicing.creditNote.nothingChosen")}
          </Text>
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
        {change.problem === undefined || change.stale ? null : <ProblemAlert problem={change.problem} />}
        <Stack direction="horizontal" justify="end">
          <Button type="submit" disabled={change.pending || !hasChanges || empty}>
            {t("invoicing.save")}
          </Button>
        </Stack>
      </Stack>
    </form>
  );
}

function ChangeLines(props: {
  readonly invoiceId: string;
  readonly value: CreditChoice;
  readonly onChange: (value: CreditChoice) => void;
  readonly onKeep: () => void;
  readonly disabled: boolean;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const { result, reload } = useResource(
    (signal) => client.get("/api/v1/invoices/{invoiceId}", { path: { invoiceId: props.invoiceId }, signal }),
    [client, props.invoiceId],
  );
  if (result.state === "loading") {
    return <Spinner label={t("shell.loading")} />;
  }
  if (result.state === "failed") {
    return <ProblemAlert problem={result.problem} onRetry={reload} />;
  }
  return (
    <Stack>
      <CreditLinesFields
        invoice={result.value}
        value={props.value}
        onChange={props.onChange}
        disabled={props.disabled}
      />
      <Stack direction="horizontal">
        <Button type="button" variant="ghost" onClick={props.onKeep}>
          {t("invoicing.creditNote.keep")}
        </Button>
      </Stack>
    </Stack>
  );
}

function Actions(props: {
  readonly note: CreditNoteResponse;
  readonly onChanged: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const change = useChange();
  const { note } = props;
  const [asking, setAsking] = useState<"confirm" | "delete" | undefined>(undefined);
  const printing = usePrintLink(change, () =>
    client.post("/api/v1/credit-notes/{creditNoteId}/print-link", { path: { creditNoteId: note.id } }),
  );
  const confirmNote = (): void => {
    void change
      .run(
        (key) =>
          client.post("/api/v1/credit-notes/{creditNoteId}/confirm", {
            path: { creditNoteId: note.id },
            headers: { "If-Match": ifMatch(note), "Idempotency-Key": key },
          }),
        { create: true, success: t("invoicing.creditNote.confirmed") },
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
          await client.delete("/api/v1/credit-notes/{creditNoteId}", {
            path: { creditNoteId: note.id },
            headers: { "If-Match": ifMatch(note) },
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
        {note.status === "draft" ? (
          <>
            <Allowed permission="Invoicing.CreditNotes.Confirm">
              <Button
                disabled={change.pending || !note.reason?.trim()}
                onClick={() => {
                  setAsking("confirm");
                }}
              >
                {t("invoicing.actions.confirm")}
              </Button>
              {!note.reason?.trim() ? (
                <Text size="base" tone="muted">
                  {t("invoicing.creditNote.reasonHint")}
                </Text>
              ) : null}
            </Allowed>
            <Allowed permission="Invoicing.CreditNotes.Delete">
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
          </>
        ) : (
          <Button disabled={change.pending} onClick={printing.print}>
            {t("invoicing.actions.print")}
          </Button>
        )}
      </Stack>
      <ConfirmDialog
        open={asking === "confirm"}
        title={t("invoicing.creditNote.confirmTitle")}
        confirmLabel={t("invoicing.confirm.action")}
        cancelLabel={t("invoicing.cancel")}
        pending={change.pending}
        onConfirm={confirmNote}
        onCancel={() => {
          setAsking(undefined);
        }}
      >
        {t("invoicing.creditNote.confirmDetail", { number: note.correctedDocumentNumber ?? "" })}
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
        {t("invoicing.creditNote.deleteDetail")}
      </ConfirmDialog>
    </>
  );
}
