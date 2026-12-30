import type { ReactNode } from "react";
import { useT } from "@eolent/shell";
import { numberOrNull } from "@eolent/shell/forms";
import { Button, Choice, Heading, Input, Select, Stack, Text } from "@eolent/ui";
import { useNumber } from "./money.ts";
import type { CreditNoteResponse, InvoiceResponse } from "./types.ts";

/** What a person chose to credit (PRD CN3): lines of the invoice with a quantity (empty: all that remains), and amounts without VAT at a rate of the invoice. */
export interface CreditChoice {
  readonly lines: Readonly<Record<string, string>>;
  readonly amounts: readonly Amount[];
}

interface Amount {
  readonly key: string;
  readonly ratePercent: string;
  readonly narration: string;
  readonly amount: string;
}

export const nothingChosen: CreditChoice = { lines: {}, amounts: [] };

/** The choice as the draft has it now. Its quantities and amounts are differences (CN8), so the person's own are their opposites. */
export function choiceOf(note: CreditNoteResponse): CreditChoice {
  const opposite = (value: number): string => String(value === 0 ? 0 : -value);
  return {
    lines: Object.fromEntries(
      note.lines.flatMap((line) =>
        line.invoiceLineId === null
          ? []
          : [[line.invoiceLineId, line.unitPrice === null ? "" : opposite(line.quantity)] as const],
      ),
    ),
    amounts: note.lines
      .filter((line) => line.invoiceLineId === null)
      .map((line) => ({
        key: line.id,
        ratePercent: String(line.taxRatePercent),
        narration: line.narration,
        amount: opposite(line.lineTotal),
      })),
  };
}

/** The lines of a request. Empty when nothing is chosen, which the caller must not send: to the backend an empty list means everything that remains. */
export function creditLines(choice: CreditChoice) {
  return [
    ...Object.entries(choice.lines).map(([invoiceLineId, quantity]) => ({
      invoiceLineId,
      quantity: numberOrNull(quantity) as number | null,
      ratePercent: null,
      narration: null,
      amount: null,
    })),
    ...choice.amounts.map((row) => ({
      invoiceLineId: null,
      quantity: null,
      ratePercent: numberOrNull(row.ratePercent) as number | null,
      narration: row.narration.trim() || null,
      amount: numberOrNull(row.amount) as number | null,
    })),
  ];
}

/** The fields that choose what is credited of one invoice. */
export function CreditLinesFields(props: {
  readonly invoice: InvoiceResponse;
  readonly value: CreditChoice;
  readonly onChange: (value: CreditChoice) => void;
  readonly disabled: boolean;
}): ReactNode {
  const t = useT();
  const number = useNumber();
  const { invoice, value, onChange, disabled } = props;
  const rates = invoice.vatRows.map((row) => String(row.ratePercent));
  const toggle = (id: string, checked: boolean): void => {
    const lines = Object.fromEntries(Object.entries(value.lines).filter(([other]) => other !== id));
    onChange({ ...value, lines: checked ? { ...lines, [id]: "" } : lines });
  };
  const set = (key: string, patch: Partial<Amount>): void => {
    onChange({
      ...value,
      amounts: value.amounts.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    });
  };
  return (
    <Stack>
      <Heading level={4}>{t("invoicing.creditNote.byLine")}</Heading>
      <Text size="sm" tone="muted">
        {t("invoicing.creditNote.quantityHint")}
      </Text>
      {invoice.lines.map((line) => {
        const chosen = value.lines[line.id];
        return (
          <Stack key={line.id} direction="horizontal" gap="md" align="center" wrap>
            <Choice
              id={`credit-${line.id}`}
              label={t("invoicing.creditNote.creditLine", {
                line: line.narration,
                quantity: number(line.quantity),
              })}
              checked={chosen !== undefined}
              disabled={disabled}
              onChange={(event) => {
                toggle(line.id, event.target.checked);
              }}
            />
            {chosen === undefined ? null : line.unitPrice === null ? (
              <Text size="sm" tone="muted">
                {t("invoicing.creditNote.wholeOnly")}
              </Text>
            ) : (
              <Input
                aria-label={t("invoicing.creditNote.quantityOf", { line: line.narration })}
                inputMode="decimal"
                numeric
                maxWidth="xs"
                value={chosen}
                disabled={disabled}
                onChange={(event) => {
                  onChange({ ...value, lines: { ...value.lines, [line.id]: event.target.value } });
                }}
              />
            )}
          </Stack>
        );
      })}
      <Heading level={4}>{t("invoicing.creditNote.byRate")}</Heading>
      {value.amounts.map((row, index) => {
        const at = index + 1;
        return (
          <Stack key={row.key} direction="horizontal" gap="md" align="center" wrap>
            <Select
              aria-label={t("invoicing.creditNote.rate", { number: at })}
              value={row.ratePercent}
              disabled={disabled}
              onChange={(event) => {
                set(row.key, { ratePercent: event.target.value });
              }}
            >
              {rates.map((rate) => (
                <option key={rate} value={rate}>
                  {`${number(Number(rate))} %`}
                </option>
              ))}
            </Select>
            <Input
              aria-label={t("invoicing.creditNote.narration", { number: at })}
              value={row.narration}
              disabled={disabled}
              onChange={(event) => {
                set(row.key, { narration: event.target.value });
              }}
            />
            <Input
              aria-label={t("invoicing.creditNote.amount", { number: at })}
              inputMode="decimal"
              numeric
              maxWidth="xs"
              value={row.amount}
              disabled={disabled}
              onChange={(event) => {
                set(row.key, { amount: event.target.value });
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={t("invoicing.creditNote.removeAmount", { number: at })}
              disabled={disabled}
              onClick={() => {
                onChange({ ...value, amounts: value.amounts.filter((other) => other.key !== row.key) });
              }}
            >
              {t("invoicing.lines.remove")}
            </Button>
          </Stack>
        );
      })}
      <Stack direction="horizontal">
        <Button
          type="button"
          variant="outline"
          disabled={disabled || rates.length === 0}
          onClick={() => {
            onChange({
              ...value,
              amounts: [
                ...value.amounts,
                { key: crypto.randomUUID(), ratePercent: rates[0] ?? "", narration: "", amount: "" },
              ],
            });
          }}
        >
          {t("invoicing.creditNote.addAmount")}
        </Button>
      </Stack>
    </Stack>
  );
}
