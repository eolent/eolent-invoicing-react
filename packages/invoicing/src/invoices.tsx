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
  Tabs,
  Text,
  Toolbar,
} from "@eolent/ui";
import type { DataGridLabels, GridColumn } from "@eolent/ui";
import { useClient } from "./client.tsx";
import type { InvoicingFilterableProperties, InvoicingSortableProperties } from "./api.ts";
import { useMoney } from "./money.ts";
import { localDay } from "./dates.ts";
import { InvoiceEditor, paymentStateLabel } from "./invoice-editor.tsx";
import { useCustomerNames } from "./kept.ts";
import { CompanyPicker, useCompanyNames } from "./picker.tsx";
import { asInvoiceBody } from "./types.ts";
import type { InvoiceResponse } from "./types.ts";

// The server orders "Created" with the newest first and in no other way, and by one column at a time: the grid offers that order and none, and a column added to the sort replaces the one before.
function serverSort<S extends { readonly id: string; readonly desc: boolean }>(sort: readonly S[]): S[] {
  return sort.slice(-1).map((entry) => (entry.id === "createdAt" ? { ...entry, desc: true } : entry));
}

// What the list declares (x-eolent-sortable and x-eolent-filterable); the search `q` and the range of issue dates stay in the toolbar.
const sortable: readonly InvoicingSortableProperties["/api/v1/invoices"][] = ["createdAt", "dueDate"];
const filterable: readonly InvoicingFilterableProperties["/api/v1/invoices"][] = [
  "status",
  "sellerId",
  "paymentState",
  "dueDate",
];
/** The views of unpaid and overdue invoices (PRD L3, L4): the value of `?view=` and the filter of the API have the same name. */
const views = ["unpaid", "overdue"] as const;

const today = (): string => new Date().toISOString().slice(0, 10);

/** The sales invoices: a filtered list, the unpaid and the overdue ones, a new draft, and the editor of the selected invoice (a draft with lines and totals from the backend, confirm, duplicate, print link). */
export function InvoicesPage(): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const date = useDate();
  // The search and the dates are in the address (`?q=2026&from=2026-01-01`); the sort and the column filters are too, as the API names them (`?sort=-createdAt&filter[status]=draft`).
  const [{ q, from, to, view: viewText }, setSearch] = useSearchState({ q: "", from: "", to: "", view: "" });
  const view = views.find((name) => name === viewText);
  // The person's own day, for what is overdue (L3).
  const asOf = localDay();
  const grid = useGridQuery<
    InvoicingSortableProperties["/api/v1/invoices"],
    InvoicingFilterableProperties["/api/v1/invoices"]
  >({ sortable, filterable });
  // The server takes one order only: the due date either way, or the creation with the newest first. An address that asks for something else is read as the closest of these.
  const [first] = grid.apiSort;
  const order = first === undefined ? [] : [first === "createdAt" ? ("-createdAt" as const) : first];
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
          asOf,
          ...(cursor === undefined ? {} : { cursor }),
          ...(q.trim() === "" ? {} : { q: q.trim() }),
        },
        // A view of what is owed is read with the oldest due date first, unless the person sorts it.
        sort: view === undefined || order.length > 0 ? order : ["dueDate"],
        filter: {
          ...viewFilter(grid.apiFilter, view),
          ...(from === "" ? {} : { issuedFrom: from }),
          ...(to === "" ? {} : { issuedTo: to }),
        },
        signal,
      }),
    [client, q, from, to, view, asOf, grid.key],
  );
  const filtered = q.trim() !== "" || from !== "" || to !== "" || grid.filtered;
  // How many confirmed invoices have no payment state, and so are in neither view (PRD L4). When none has one, payments are not recorded in this application.
  const counts = useResource(
    async (signal) => {
      if (view === undefined) {
        return undefined;
      }
      const count = async (filter: { readonly status: string } | { readonly paymentState: string }) =>
        (await client.get("/api/v1/invoices", { query: { limit: 1, includeTotal: true }, filter, signal }))
          .totalCount ?? 0;
      const [confirmed, unknown] = await Promise.all([
        count({ status: "confirmed" }),
        count({ paymentState: "unknown" }),
      ]);
      return { confirmed, unknown };
    },
    [client, view],
  );
  const counted = view !== undefined && counts.result.state === "done" ? counts.result.value : undefined;
  const unknown = counted?.unknown ?? 0;
  const noPayments = unknown > 0 && unknown >= (counted?.confirmed ?? 0);
  const emptyText =
    view === undefined
      ? t(filtered ? "invoicing.empty" : "invoicing.invoices.none")
      : noPayments
        ? t("invoicing.views.noPayments")
        : t(view === "unpaid" ? "invoicing.views.noneUnpaid" : "invoicing.views.noneOverdue");
  const customerName = useCustomerNames(list.items);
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
  const sellerItems = sellers.result.state === "done" ? sellers.result.value.items : [];
  // A filter that came with the address keeps its column, so it is never applied without its control.
  const sellerColumn = manySellers || grid.filters.sellerId !== undefined;
  // The columns are built once per language and set of sellers: a new cell function would remount its cells. The cells read what was loaded since through a ref.
  const latest = useRef({ customerName, sellerLabel, money, setSelected });
  latest.current = { customerName, sellerLabel, money, setSelected };
  const sellerOptions = sellerItems.map((item) => ({ value: item.id, label: sellerLabel(item.id) }));
  // With one seller there is no such column, so its names arriving rebuilds nothing.
  const sellerKey = sellerColumn ? JSON.stringify(sellerOptions) : "";
  const allColumns = useMemo<readonly GridColumn<InvoiceResponse>[]>(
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
        cell: (invoice) => latest.current.customerName(invoice),
      },
      ...(sellerColumn
        ? [
            {
              id: "sellerId",
              header: t("invoicing.invoices.seller"),
              filter: { kind: "select" as const, options: sellerOptions },
              cell: (invoice: InvoiceResponse) =>
                invoice.snapshot?.seller.name ?? latest.current.sellerLabel(invoice.sellerId),
            },
          ]
        : []),
      {
        id: "issueDate",
        header: t("invoicing.field.issueDate"),
        cell: (invoice) => date(invoice.issueDate),
      },
      {
        id: "dueDate",
        header: t("invoicing.field.dueDate"),
        sortable: true,
        filter: { kind: "range", type: "date" },
        cell: (invoice) => date(invoice.dueDate),
      },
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
        id: "paymentState",
        header: t("invoicing.field.paymentState"),
        filter: {
          kind: "select",
          options: ["unpaid", "partlyPaid", "paid", "unknown"].map((value) => ({
            value,
            label: t(`invoicing.paymentState.${value}`),
          })),
        },
        cell: (invoice) => (invoice.paymentState === null ? "" : paymentStateLabel(t, invoice.paymentState)),
      },
      {
        id: "outstanding",
        header: t("invoicing.field.outstanding"),
        cell: (invoice) => latest.current.money(invoice.outstanding, invoice.currency),
      },
      {
        id: "creditedTotal",
        header: t("invoicing.field.creditedTotal"),
        cell: (invoice) =>
          invoice.creditedTotal ? latest.current.money(invoice.creditedTotal, invoice.currency) : "",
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
  // The views of what is owed have the columns L4 names, and the number to open the invoice by.
  const columns = useMemo(
    () =>
      view === undefined
        ? allColumns
        : ["documentNumber", "dueDate", "customerCompanyId", "grandTotal", "outstanding"].flatMap((id) =>
            allColumns.filter((column) => column.id === id),
          ),
    [allColumns, view],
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
      <Tabs
        label={t("invoicing.views.label")}
        value={view ?? "all"}
        onValueChange={(value) => {
          setSearch({ view: value === "all" ? "" : value });
        }}
        tabs={[
          { id: "all", label: t("invoicing.views.all") },
          { id: "unpaid", label: t("invoicing.views.unpaid") },
          { id: "overdue", label: t("invoicing.views.overdue") },
        ]}
      >
        <Stack>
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
          {view !== undefined && counts.result.state === "failed" ? (
            <ProblemAlert problem={counts.result.problem} onRetry={counts.reload} />
          ) : null}
          {unknown === 0 || noPayments ? null : (
            <Text size="sm" tone="muted">
              {t("invoicing.views.unknown", { count: unknown })}
            </Text>
          )}
          <DataGrid
            columns={columns}
            rows={list.items}
            getRowId={(invoice) => invoice.id}
            labels={labels}
            sort={serverSort(grid.sort.slice(0, 1))}
            onSortChange={(sort) => {
              grid.onSortChange(serverSort(sort));
            }}
            filters={grid.filters}
            onFiltersChange={grid.onFiltersChange}
            selectedId={selected}
            loading={list.loading}
            empty={
              list.problem === undefined ? (
                <EmptyState
                  action={
                    filtered || view !== undefined ? undefined : (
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
                  {emptyText}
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
        </Stack>
      </Tabs>
    </Page>
  );
}

// A view of what is owed is of confirmed invoices by definition: a filter of the state or the payment left in the address does not apply to it.
function viewFilter<F extends Readonly<Partial<Record<"status" | "paymentState", unknown>>>>(
  filter: F,
  view: (typeof views)[number] | undefined,
) {
  if (view === undefined) {
    return filter;
  }
  const rest = Object.entries(filter).filter(([name]) => name !== "status" && name !== "paymentState");
  return { ...(Object.fromEntries(rest) as Partial<F>), [view]: "true" };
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
