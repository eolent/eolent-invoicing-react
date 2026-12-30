import { useState } from "react";
import type { ReactNode } from "react";
import { ifMatch, ApiError } from "@eolent/api-client";
import { Allowed, usePermission } from "@eolent/core/react";
import { ProblemAlert, useIsoSuggestions, useT } from "@eolent/shell";
import { useChange, useResource } from "@eolent/shell/data";
import { Fields, StaleNotice, integerOrNull, numberOrNull } from "@eolent/shell/forms";
import type { Values } from "@eolent/shell/forms";
import { Button, Page, Spinner, Stack, Text } from "@eolent/ui";
import { useClient } from "./client.tsx";
import { CompanyPicker } from "./picker.tsx";

const manage = "Invoicing.Catalog.Manage";

/** A payment term above this between businesses needs an express agreement that is not grossly unfair (PRD CL1). */
export const longPaymentTermDays = 60;

/** The invoicing settings of a customer: the customer group that picks its price list, the e-mail the invoices go to, the payment term and the credit limit (a warning, never a refusal). A customer is a Parties company chosen from the list. */
export function CustomerSettingsPage(): ReactNode {
  const t = useT();
  const [company, setCompany] = useState("");
  return (
    <Page title={t("invoicing.settings.title")} gap="xl">
      <CompanyPicker
        id="settings-company"
        label={t("invoicing.field.customer")}
        value={company}
        onChange={setCompany}
      />
      {company === "" ? null : <Settings key={company} companyId={company} />}
    </Page>
  );
}

function Settings(props: { readonly companyId: string }): ReactNode {
  const t = useT();
  const client = useClient();
  const change = useChange();
  const allowed = usePermission(manage);
  const groups = useResource((signal) => client.get("/api/v1/customer-groups", { signal }), [client]);
  // A customer that has no settings yet is a 404: the form is then empty and the save creates them (no version to send); a customer that has them is changed with the version that was loaded.
  const { result, reload } = useResource(
    (signal) =>
      client
        .get("/api/v1/customers/{customerCompanyId}/invoicing-settings", {
          path: { customerCompanyId: props.companyId },
          signal,
        })
        .catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 404) {
            return undefined;
          }
          throw error;
        }),
    [client, props.companyId],
  );
  const [edits, setEdits] = useState<Values>({});
  const iso = useIsoSuggestions();
  if (result.state === "loading") {
    return <Spinner label={t("shell.loading")} />;
  }
  if (result.state === "failed") {
    return <ProblemAlert problem={result.problem} onRetry={reload} />;
  }
  const existing = result.value;
  const original: Values = {
    customerGroupId: existing?.customerGroupId ?? "",
    invoicingEmail: existing?.invoicingEmail ?? "",
    paymentTermDays: String(existing?.paymentTermDays ?? ""),
    creditLimit: String(existing?.creditLimit ?? ""),
    creditCurrency: existing?.creditCurrency ?? "",
  };
  const values: Values = { ...original, ...edits };
  const options = [
    { value: "", label: "" },
    ...(groups.result.state === "done"
      ? groups.result.value.items.map((group) => ({ value: group.id, label: group.name }))
      : []),
  ];
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!allowed) {
          return;
        }
        void change
          .run(() =>
            client.put("/api/v1/customers/{customerCompanyId}/invoicing-settings", {
              path: { customerCompanyId: props.companyId },
              ...(existing === undefined ? {} : { headers: { "If-Match": ifMatch(existing) } }),
              body: {
                customerGroupId:
                  (values.customerGroupId ?? "") === "" ? null : (values.customerGroupId ?? ""),
                invoicingEmail:
                  (values.invoicingEmail ?? "").trim() === "" ? null : (values.invoicingEmail ?? "").trim(),
                // Named in every save: the form holds what was loaded, and an emptied field clears the value.
                paymentTermDays: integerOrNull(values.paymentTermDays) as number | null,
                creditLimit: numberOrNull(values.creditLimit) as number | null,
                creditCurrency: (values.creditCurrency ?? "").trim().toUpperCase() || null,
              },
            }),
          )
          .then((saved) => {
            if (saved !== undefined) {
              setEdits({});
              reload();
            }
          });
      }}
    >
      <Stack>
        <Fields
          prefix="settings"
          columns={2}
          specs={[
            { name: "customerGroupId", label: t("invoicing.field.group"), type: "select", options },
            { name: "invoicingEmail", label: t("invoicing.field.invoicingEmail"), type: "email" },
            {
              name: "paymentTermDays",
              label: t("invoicing.field.paymentTerm"),
              type: "integer",
              help: t("invoicing.help.customerTerm"),
            },
            {
              name: "creditLimit",
              label: t("invoicing.field.creditLimit"),
              type: "decimal",
              help: t("invoicing.help.creditLimit"),
            },
            {
              name: "creditCurrency",
              label: t("invoicing.field.creditCurrency"),
              help: t("invoicing.help.currency"),
              suggestions: iso.currencies,
            },
          ]}
          values={values}
          errors={change.fields}
          disabled={change.pending || !allowed}
          onChange={(name, value) => {
            setEdits((previous) => ({ ...previous, [name]: value }));
          }}
        />
        {Number(values.paymentTermDays) > longPaymentTermDays ? (
          <Text role="note" size="sm" tone="muted">
            {t("invoicing.terms.long")}
          </Text>
        ) : null}
        <StaleNotice
          stale={change.stale}
          onReload={() => {
            change.clear();
            reload();
          }}
          title={t("invoicing.stale.title")}
          detail={t("invoicing.stale.detail")}
          reloadLabel={t("invoicing.stale.reload")}
        />
        {change.problem === undefined || change.stale ? null : <ProblemAlert problem={change.problem} />}
        <Allowed permission={manage}>
          <Stack direction="horizontal" justify="end">
            <Button type="submit" disabled={change.pending || Object.keys(edits).length === 0}>
              {t("invoicing.save")}
            </Button>
          </Stack>
        </Allowed>
      </Stack>
    </form>
  );
}
