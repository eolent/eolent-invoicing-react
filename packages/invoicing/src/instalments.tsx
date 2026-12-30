import { useState } from "react";
import type { ReactNode } from "react";
import { ifMatch } from "@eolent/api-client";
import { usePermission } from "@eolent/core/react";
import { ProblemAlert, useDate, useT, useUnsavedChanges } from "@eolent/shell";
import { useChange } from "@eolent/shell/data";
import { StaleNotice, numberOrNull } from "@eolent/shell/forms";
import {
  Button,
  Heading,
  Input,
  Label,
  RowActions,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Text,
} from "@eolent/ui";
import { currencyDigits, fromCents, splitAmount, toCents } from "./amounts.ts";
import { useClient } from "./client.tsx";
import { addMonths } from "./dates.ts";
import { useMoney } from "./money.ts";
import type { InvoiceResponse } from "./types.ts";

const most = 60;

interface Row {
  readonly key: string;
  readonly dueDate: string;
  readonly amount: string;
}

/**
 * The instalments of an invoice (PRD IP1 to IP4): the schedule of a draft, edited and saved as a whole (2 to 60 dates and amounts, an empty list removes them), with what is still missing to the grand
 * total and a split of it into monthly amounts; on a confirmed invoice, and for who may not change drafts, the schedule as it is.
 */
export function Instalments(props: {
  readonly invoice: InvoiceResponse;
  /** The grand total the backend computed, or undefined while it is not known. */
  readonly grandTotal: number | undefined;
  readonly onChanged: () => void;
  readonly onReload: () => void;
}): ReactNode {
  const t = useT();
  const date = useDate();
  const money = useMoney();
  const allowed = usePermission("Invoicing.Invoices.Update");
  const { invoice } = props;
  if (invoice.status === "draft" && allowed) {
    return <Schedule {...props} />;
  }
  if (invoice.instalments.length === 0) {
    return null;
  }
  return (
    <Stack>
      <Heading level={3}>{t("invoicing.instalments.title")}</Heading>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("invoicing.field.dueDate")}</TableHead>
            <TableHead>{t("invoicing.field.amount")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoice.instalments.map((item) => (
            <TableRow key={item.dueDate}>
              <TableCell>{date(item.dueDate)}</TableCell>
              <TableCell>{money(item.amount, invoice.currency)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Stack>
  );
}

function Schedule(props: {
  readonly invoice: InvoiceResponse;
  readonly grandTotal: number | undefined;
  readonly onChanged: () => void;
  readonly onReload: () => void;
}): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const change = useChange();
  const { invoice, grandTotal } = props;
  const saved: readonly Row[] = invoice.instalments.map((item) => ({
    key: item.dueDate,
    dueDate: item.dueDate,
    amount: String(item.amount),
  }));
  // Undefined while nothing was touched: then the rows are those of the invoice, whatever else changed it meanwhile.
  const [edited, setEdited] = useState<readonly Row[] | undefined>(undefined);
  const [parts, setParts] = useState("3");
  const [first, setFirst] = useState<string | undefined>(undefined);
  const [refused, setRefused] = useState(false);
  const rows = edited ?? saved;
  useUnsavedChanges(edited !== undefined);
  const firstDay = first ?? saved[0]?.dueDate ?? invoice.dueDate;

  const set = (key: string, patch: Partial<Row>): void => {
    setEdited(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };
  const total = grandTotal === undefined ? undefined : toCents(grandTotal);
  const amounts = rows.map((row) => (row.amount.trim() === "" ? 0n : toCents(row.amount)));
  const sum = amounts.reduce<bigint | undefined>(
    (all, amount) => (all === undefined || amount === undefined ? undefined : all + amount),
    0n,
  );
  const missing = total === undefined || sum === undefined ? undefined : total - sum;
  const shown = (cents: bigint): string => money(Number(fromCents(cents)), invoice.currency);

  const split = (): void => {
    const count = /^\d+$/.test(parts.trim()) ? Number(parts) : 0;
    const shares =
      total === undefined || count < 2 || count > most || firstDay === ""
        ? undefined
        : splitAmount(total, count, currencyDigits(invoice.currency));
    setRefused(shares === undefined);
    if (shares !== undefined) {
      setEdited(
        shares.map((share, index) => ({
          key: crypto.randomUUID(),
          dueDate: addMonths(firstDay, index),
          amount: fromCents(share),
        })),
      );
    }
  };

  // The backend points at a refused row as `instalments[1].amount` or `instalments/1/amount`.
  const errors = new Map(
    Object.entries(change.fields).map(([name, message]) => [
      name.replace(/\[(\d+)\]/g, "/$1").replace(/\./g, "/"),
      message,
    ]),
  );

  return (
    <form
      noValidate
      aria-label={t("invoicing.instalments.title")}
      onSubmit={(event) => {
        event.preventDefault();
        if (edited === undefined || edited.length === 1) {
          return;
        }
        void change
          .run(() =>
            client.put("/api/v1/invoices/{invoiceId}/instalments", {
              path: { invoiceId: invoice.id },
              body: {
                instalments: edited.map((row) => ({
                  dueDate: row.dueDate || null,
                  amount: numberOrNull(row.amount) as number | null,
                })),
              },
              headers: { "If-Match": ifMatch(invoice) },
            }),
          )
          .then((done) => {
            if (done !== undefined) {
              setEdited(undefined);
              props.onChanged();
            }
          });
      }}
    >
      <Stack>
        <Heading level={3}>{t("invoicing.instalments.title")}</Heading>
        {rows.length === 0 ? (
          <Text size="base" tone="muted">
            {t("invoicing.instalments.none")}
          </Text>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("invoicing.field.dueDate")}</TableHead>
                <TableHead>{t("invoicing.field.amount")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => {
                const number = index + 1;
                const error = errors.get(`instalments/${String(index)}/dueDate`);
                const amountError = errors.get(`instalments/${String(index)}/amount`);
                return (
                  <TableRow key={row.key}>
                    <TableCell valign="top">
                      <Input
                        type="date"
                        aria-label={t("invoicing.instalments.date", { number })}
                        aria-invalid={error === undefined ? undefined : true}
                        value={row.dueDate}
                        disabled={change.pending}
                        onChange={(event) => {
                          set(row.key, { dueDate: event.target.value });
                        }}
                      />
                      {error === undefined ? null : (
                        <Text size="sm" tone="destructive">
                          {error}
                        </Text>
                      )}
                    </TableCell>
                    <TableCell valign="top">
                      <Input
                        inputMode="decimal"
                        numeric
                        aria-label={t("invoicing.instalments.amount", { number })}
                        aria-invalid={amountError === undefined ? undefined : true}
                        value={row.amount}
                        disabled={change.pending}
                        onChange={(event) => {
                          set(row.key, { amount: event.target.value });
                        }}
                      />
                      {amountError === undefined ? null : (
                        <Text size="sm" tone="destructive">
                          {amountError}
                        </Text>
                      )}
                    </TableCell>
                    <TableCell valign="top">
                      <RowActions>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={t("invoicing.instalments.remove", { number })}
                          disabled={change.pending}
                          onClick={() => {
                            setEdited(rows.filter((other) => other.key !== row.key));
                          }}
                        >
                          {t("invoicing.lines.remove")}
                        </Button>
                      </RowActions>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {rows.length === 0 || missing === undefined ? null : (
          <Text role="status" size="sm" tone={missing === 0n ? "muted" : "destructive"}>
            {missing === 0n
              ? t("invoicing.instalments.complete")
              : missing > 0n
                ? t("invoicing.instalments.missing", { amount: shown(missing) })
                : t("invoicing.instalments.over", { amount: shown(-missing) })}
          </Text>
        )}
        {rows.length === 1 ? (
          <Text size="sm" tone="muted">
            {t("invoicing.instalments.atLeastTwo")}
          </Text>
        ) : null}
        <Stack direction="horizontal" gap="md" align="end" wrap>
          <Stack gap="xs">
            <Label htmlFor="instalments-parts">{t("invoicing.instalments.parts")}</Label>
            <Input
              id="instalments-parts"
              inputMode="numeric"
              maxWidth="xs"
              value={parts}
              onChange={(event) => {
                setParts(event.target.value);
              }}
            />
          </Stack>
          <Stack gap="xs">
            <Label htmlFor="instalments-first">{t("invoicing.instalments.firstDate")}</Label>
            <Input
              id="instalments-first"
              type="date"
              maxWidth="xs"
              value={firstDay}
              onChange={(event) => {
                setFirst(event.target.value);
              }}
            />
          </Stack>
          <Button type="button" variant="outline" disabled={change.pending} onClick={split}>
            {t("invoicing.instalments.split")}
          </Button>
        </Stack>
        {refused ? (
          <Text role="alert" size="sm" tone="destructive">
            {t("invoicing.instalments.splitRefused")}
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
        <Stack direction="horizontal" gap="md" justify="end" wrap>
          <Button
            type="button"
            variant="outline"
            disabled={change.pending || rows.length >= most}
            onClick={() => {
              setEdited([...rows, { key: crypto.randomUUID(), dueDate: "", amount: "" }]);
            }}
          >
            {t("invoicing.instalments.add")}
          </Button>
          {rows.length === 0 ? null : (
            <Button
              type="button"
              variant="ghost"
              disabled={change.pending}
              onClick={() => {
                setEdited([]);
              }}
            >
              {t("invoicing.instalments.removeAll")}
            </Button>
          )}
          <Button type="submit" disabled={change.pending || edited === undefined || edited.length === 1}>
            {t("invoicing.instalments.save")}
          </Button>
        </Stack>
      </Stack>
    </form>
  );
}
