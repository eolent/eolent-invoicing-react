import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Allowed } from "@eolent/core/react";
import {
  ProblemAlert,
  RecordLink,
  useDate,
  useGridQuery,
  useSearchState,
  useSelectedRecord,
  useT,
  useCreateRequest,
} from "@eolent/shell";
import { useChange, useList, useResource } from "@eolent/shell/data";
import { Fields, FormActions } from "@eolent/shell/forms";
import type { FieldSpec, Values } from "@eolent/shell/forms";
import {
  Badge,
  Button,
  DataGrid,
  Dialog,
  EmptyState,
  Input,
  Label,
  LoadMore,
  Page,
  Stack,
  Text,
  Toolbar,
} from "@eolent/ui";
import type { DataGridLabels, GridColumn } from "@eolent/ui";
import { useClient } from "./client.tsx";
import type { InvoicingFilterableProperties, InvoicingSortableProperties } from "./api.ts";
import { useMoney } from "./money.ts";
import { InvoiceEditor } from "./invoice-editor.tsx";
import { CompanyPicker, useCompanyNames } from "./picker.tsx";
import { asInvoiceBody } from "./types.ts";
import type { InvoiceResponse } from "./types.ts";

// What the list declares (x-eolent-sortable and x-eolent-filterable); the search `q` and the range of issue dates stay in the toolbar.
const sortable: readonly InvoicingSortableProperties["/api/v1/invoices"][] = ["createdAt"];
const filterable: readonly InvoicingFilterableProperties["/api/v1/invoices"][] = ["status", "sellerId"];

const today = (): string => new Date().toISOString().slice(0, 10);

/** The sales invoices: a filtered list, a new draft, and the editor of the selected invoice (a draft with lines and totals from the backend, confirm, duplicate, print link). */
export function InvoicesPage(): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const date = useDate();
  // The search and the dates are in the address (`?q=2026&from=2026-01-01`); the sort and the column filters are too, as the API names them (`?sort=-createdAt&filter[status]=draft`).
  const [{ q, from, to }, setSearch] = useSearchState({ q: "", from: "", to: "" });
  const grid = useGridQuery<
    InvoicingSortableProperties["/api/v1/invoices"],
    InvoicingFilterableProperties["/api/v1/invoices"]
  >({ sortable, filterable });
  // The open invoice is in the address (`/invoices/<id>`): it can be linked, reloaded and left with Back.
  const [selected, setSelected] = useSelectedRecord("/invoices");
  const [creating, setCreating] = useState(false);
  useCreateRequest(() => {
    setCreating(true);
  });
  const sellers = useResource((signal) => client.get("/api/v1/sellers", { signal }), [client]);
  const list = useList(
    (cursor, signal) =>
      client.get("/api/v1/invoices", {
        query: {
          limit: 25,
          ...(cursor === undefined ? {} : { cursor }),
          ...(q.trim() === "" ? {} : { q: q.trim() }),
        },
        sort: grid.apiSort,
        filter: {
          ...grid.apiFilter,
          ...(from === "" ? {} : { issuedFrom: from }),
          ...(to === "" ? {} : { issuedTo: to }),
        },
        signal,
      }),
    [client, q, from, to, grid.key],
  );
  const customerName = useCompanyNames(list.items.map((invoice) => invoice.customerCompanyId));
  const sellerName = useCompanyNames(
    sellers.result.state === "done" ? sellers.result.value.items.map((item) => item.companyId) : [],
  );
  const sellerLabel = (id: string): string => {
    const found =
      sellers.result.state === "done" ? sellers.result.value.items.find((item) => item.id === id) : undefined;
    return found === undefined ? id : sellerName(found.companyId);
  };
  // The seller of an invoice is shown only when the tenant has more than one; with one it says nothing.
  const manySellers = sellers.result.state === "done" && sellers.result.value.items.length > 1;
  const filtered = q.trim() !== "" || from !== "" || to !== "" || grid.filtered;
  const sellerItems = sellers.result.state === "done" ? sellers.result.value.items : [];
  // A filter that came with the address keeps its column, so it is never applied without its control.
  const sellerColumn = manySellers || grid.filters.sellerId !== undefined;
  // The columns are built once per language and set of sellers: a new cell function would remount its cells. The cells read what was loaded since through a ref.
  const latest = useRef({ customerName, sellerLabel, money, setSelected });
  latest.current = { customerName, sellerLabel, money, setSelected };
  const sellerOptions = sellerItems.map((item) => ({ value: item.id, label: sellerLabel(item.id) }));
  // With one seller there is no such column, so its names arriving rebuilds nothing.
  const sellerKey = sellerColumn ? JSON.stringify(sellerOptions) : "";
  const columns = useMemo<readonly GridColumn<InvoiceResponse>[]>(
    () => [
      {
        id: "documentNumber",
        header: t("invoicing.field.number"),
        hideable: false,
        cell: (invoice) => (
          <RecordLink
            base="/invoices"
            id={invoice.id}
            variant="ghost"
            size="sm"
            onSelect={() => {
              latest.current.setSelected(invoice.id);
            }}
          >
            {invoice.documentNumber ?? (
              <Text as="span" italic tone="muted">
                {t("invoicing.invoices.draftNumber")}
              </Text>
            )}
          </RecordLink>
        ),
      },
      {
        id: "customerCompanyId",
        header: t("invoicing.field.customer"),
        cell: (invoice) => latest.current.customerName(invoice.customerCompanyId),
      },
      ...(sellerColumn
        ? [
            {
              id: "sellerId",
              header: t("invoicing.invoices.seller"),
              filter: { kind: "select" as const, options: sellerOptions },
              cell: (invoice: InvoiceResponse) => latest.current.sellerLabel(invoice.sellerId),
            },
          ]
        : []),
      {
        id: "issueDate",
        header: t("invoicing.field.issueDate"),
        cell: (invoice) => date(invoice.issueDate),
      },
      { id: "dueDate", header: t("invoicing.field.dueDate"), cell: (invoice) => date(invoice.dueDate) },
      {
        id: "status",
        header: t("invoicing.field.status"),
        filter: {
          kind: "select",
          options: [
            { value: "draft", label: t("invoicing.status.draft") },
            { value: "confirmed", label: t("invoicing.status.confirmed") },
          ],
        },
        cell: (invoice) => (
          <Badge variant={invoice.status === "confirmed" ? "default" : "secondary"}>
            {t(`invoicing.status.${invoice.status}`)}
          </Badge>
        ),
      },
      {
        id: "grandTotal",
        header: t("invoicing.field.grandTotal"),
        cell: (invoice) => latest.current.money(invoice.grandTotal, invoice.currency),
      },
      {
        id: "createdAt",
        header: t("invoicing.field.createdAt"),
        sortable: true,
        cell: (invoice) => date(invoice.createdAt),
      },
    ],
    // The options are read through their text: the array is new on every render.
    [t, date, sellerColumn, sellerKey],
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
      title={t("invoicing.invoices.title")}
      actions={
        <Allowed permission="Invoicing.Invoices.Create">
          <Button
            onClick={() => {
              setCreating(true);
            }}
          >
            {t("invoicing.invoices.new")}
          </Button>
        </Allowed>
      }
      detail={
        <>
          {selected === undefined ? null : (
            <InvoiceEditor
              key={selected}
              id={selected}
              onChanged={list.reload}
              onOpen={setSelected}
              onClose={() => {
                setSelected(undefined);
                list.reload();
              }}
            />
          )}
          <Dialog
            open={creating}
            title={t("invoicing.invoices.new")}
            onClose={() => {
              setCreating(false);
            }}
          >
            <NewInvoice
              sellers={
                sellers.result.state === "done"
                  ? sellers.result.value.items
                      .filter((item) => item.status === "active")
                      .map((item) => ({ value: item.id, label: sellerLabel(item.id) }))
                  : []
              }
              onCreated={(id) => {
                setCreating(false);
                setSelected(id);
                list.reload();
              }}
              onCancel={() => {
                setCreating(false);
              }}
            />
          </Dialog>
        </>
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
          <Label htmlFor="invoices-from">{t("invoicing.invoices.issuedFrom")}</Label>
          <Input
            id="invoices-from"
            type="date"
            maxWidth="xs"
            value={from}
            onChange={(event) => {
              setSearch({ from: event.target.value });
            }}
          />
        </Stack>
        <Stack gap="xs">
          <Label htmlFor="invoices-to">{t("invoicing.invoices.issuedTo")}</Label>
          <Input
            id="invoices-to"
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
        getRowId={(invoice) => invoice.id}
        labels={labels}
        sort={grid.sort}
        onSortChange={grid.onSortChange}
        filters={grid.filters}
        onFiltersChange={grid.onFiltersChange}
        selectedId={selected}
        loading={list.loading}
        empty={
          list.problem === undefined ? (
            <EmptyState
              action={
                filtered ? undefined : (
                  <Allowed permission="Invoicing.Invoices.Create">
                    <Button
                      onClick={() => {
                        setCreating(true);
                      }}
                    >
                      {t("invoicing.invoices.new")}
                    </Button>
                  </Allowed>
                )
              }
            >
              {t(filtered ? "invoicing.empty" : "invoicing.invoices.none")}
            </EmptyState>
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

function NewInvoice(props: {
  readonly sellers: readonly { readonly value: string; readonly label: string }[];
  readonly onCreated: (id: string) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const change = useChange();
  const [values, setValues] = useState<Values>(() => ({ issueDate: today() }));
  // With exactly one seller there is nothing to choose: it is selected.
  const onlySeller = props.sellers.length === 1 ? props.sellers[0]?.value : undefined;
  useEffect(() => {
    if (onlySeller !== undefined) {
      setValues((previous) =>
        previous.sellerId === undefined || previous.sellerId === ""
          ? { ...previous, sellerId: onlySeller }
          : previous,
      );
    }
  }, [onlySeller]);
  const specs: readonly FieldSpec[] = [
    {
      name: "sellerId",
      label: t("invoicing.invoices.seller"),
      required: true,
      type: "select",
      options: [{ value: "", label: "" }, ...props.sellers],
    },
    { name: "issueDate", label: t("invoicing.field.issueDate"), type: "date" },
  ];
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void change
          .run(
            (key) =>
              client.post("/api/v1/invoices", {
                // The seller fills the other header fields (currency, payment term, language) when they are left out.
                body: asInvoiceBody({
                  sellerId: (values.sellerId ?? "") || null,
                  customerCompanyId: (values.customerCompanyId ?? "") || null,
                  issueDate: (values.issueDate ?? "") || null,
                  isReverseCharge: false,
                }),
                headers: { "Idempotency-Key": key },
              }),
            { create: true },
          )
          .then((invoice) => {
            if (invoice !== undefined) {
              props.onCreated(invoice.id);
            }
          });
      }}
    >
      <Stack>
        <Fields
          prefix="new-invoice"
          specs={specs}
          values={values}
          errors={change.fields}
          disabled={change.pending}
          onChange={(name, value) => {
            setValues((previous) => ({ ...previous, [name]: value }));
          }}
        />
        <CompanyPicker
          id="new-invoice-customer"
          label={t("invoicing.field.customer")}
          value={values.customerCompanyId ?? ""}
          disabled={change.pending}
          onChange={(id) => {
            setValues((previous) => ({ ...previous, customerCompanyId: id }));
          }}
        />
        {change.fields.customerCompanyId === undefined ? null : (
          <Text role="alert" size="sm" tone="destructive">
            {change.fields.customerCompanyId}
          </Text>
        )}
        {change.problem === undefined ? null : <ProblemAlert problem={change.problem} />}
        <FormActions>
          <Button variant="outline" onClick={props.onCancel}>
            {t("invoicing.cancel")}
          </Button>
          <Button type="submit" disabled={change.pending}>
            {t("invoicing.create")}
          </Button>
        </FormActions>
      </Stack>
    </form>
  );
}
