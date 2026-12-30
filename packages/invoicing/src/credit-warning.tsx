import type { ReactNode } from "react";
import { ProblemAlert, useT } from "@eolent/shell";
import { useResource } from "@eolent/shell/data";
import { Alert, AlertDescription, AlertTitle } from "@eolent/ui";
import { useClient } from "./client.tsx";
import { useMoney } from "./money.ts";
import type { InvoiceResponse } from "./types.ts";

/**
 * Says that the customer of a draft would be above the credit limit with it (PRD CL2, CL3): the limit, what is open, and what is unknown because no payment state is recorded. A warning only: nothing
 * on the screen is disabled by it. Nothing is shown when there is no limit or it is not passed.
 */
export function CreditWarning(props: { readonly invoice: InvoiceResponse }): ReactNode {
  const t = useT();
  const client = useClient();
  const money = useMoney();
  const { invoice } = props;
  // Asked again after every change of the draft: the draft's own total is part of the question.
  const { result, reload } = useResource(
    (signal) =>
      client.get("/api/v1/customers/{customerCompanyId}/credit-position", {
        path: { customerCompanyId: invoice.customerCompanyId },
        query: { draftId: invoice.id },
        signal,
      }),
    [client, invoice.customerCompanyId, invoice.id, invoice.version],
  );
  if (result.state === "failed") {
    return <ProblemAlert problem={result.problem} onRetry={reload} />;
  }
  if (result.state === "loading" || !result.value.exceeded || result.value.currency === null) {
    return null;
  }
  const { creditLimit, currency, openAmount, unknownAmount, otherCurrencies } = result.value;
  return (
    <Alert>
      <AlertTitle>{t("invoicing.credit.exceeded")}</AlertTitle>
      <AlertDescription>
        {t("invoicing.credit.detail", {
          limit: money(creditLimit, currency),
          open: money(openAmount, currency),
        })}
      </AlertDescription>
      {unknownAmount === null || unknownAmount === 0 ? null : (
        <AlertDescription>
          {t("invoicing.credit.unknown", { amount: money(unknownAmount, currency) })}
        </AlertDescription>
      )}
      {otherCurrencies ? <AlertDescription>{t("invoicing.credit.otherCurrencies")}</AlertDescription> : null}
    </Alert>
  );
}
