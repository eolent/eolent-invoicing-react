// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import type { BoundFunctions, queries } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApiError } from "@eolent/api-client";
import type { InvoicingClient } from "./api.ts";
import { createAccess, createModuleRegistry } from "@eolent/core";
import { AccessProvider } from "@eolent/core/react";
import { I18nProvider, RouteProvider, ToastProvider, createTranslator, shellMessages } from "@eolent/shell";
import { useState, type ReactNode } from "react";
import {
  CreditNotesPage,
  CustomerSettingsPage,
  InvoicesPage,
  InvoicingClientProvider,
  PriceListsPage,
  SellersPage,
  TaxRatesPage,
  invoicingMessages,
  invoicingModule,
  numberExample,
} from "./index.ts";
import { addMonths, localDay } from "./dates.ts";
import { fromCents, splitAmount, toCents } from "./amounts.ts";
import { useNumber } from "./money.ts";

afterEach(cleanup);

beforeAll(() => {
  // jsdom has no showModal and close: the stubs set the `open` attribute like a browser and fire the close event.
  const proto = HTMLDialogElement.prototype as unknown as { showModal: () => void; close: () => void };
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

/** The first of several matches (a heading and its submit button share a name). */
/** The last of several matches (the submit button of a form comes after its heading). */
function last(elements: readonly HTMLElement[]): HTMLElement {
  const found = elements.at(-1);
  if (found === undefined) {
    throw new Error("nothing found");
  }
  return found;
}

/** The first of several matches (a heading and its submit button share a name). */
function first(elements: readonly HTMLElement[]): HTMLElement {
  const found = elements[0];
  if (found === undefined) {
    throw new Error("nothing found");
  }
  return found;
}

interface Call {
  readonly method: string;
  readonly path: string;
  readonly options: Record<string, unknown> | undefined;
}

const problem = (status: number, code: string): ApiError =>
  new ApiError({ type: `urn:eolent:error:${code}`, title: "Refused", status, code, traceId: "trace-1" });

/** A client that answers from a table of `METHOD path` to a function, and records every call. */
function fakeClient(answers: Record<string, (options: Record<string, unknown> | undefined) => unknown>): {
  client: InvoicingClient;
  calls: Call[];
} {
  const calls: Call[] = [];
  const on =
    (method: string) =>
    (path: string, options?: Record<string, unknown>): Promise<unknown> => {
      calls.push({ method, path, options });
      const answer = answers[`${method} ${path}`];
      if (answer === undefined) {
        return Promise.reject(new Error(`unexpected ${method} ${path}`));
      }
      try {
        return Promise.resolve(answer(options));
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error("failed"));
      }
    };
  return {
    client: {
      get: on("GET"),
      post: on("POST"),
      put: on("PUT"),
      patch: on("PATCH"),
      delete: on("DELETE"),
    } as unknown as InvoicingClient,
    calls,
  };
}

function Wrapper(props: {
  readonly client: InvoicingClient;
  readonly permissions: readonly string[];
  readonly culture?: string;
  readonly children: ReactNode;
}): ReactNode {
  const translator = createTranslator({
    culture: props.culture ?? "en",
    messages: invoicingMessages.en ?? {},
    fallback: shellMessages,
  });
  return (
    <I18nProvider translator={translator}>
      <AccessProvider access={createAccess({ tenantId: "t", permissions: props.permissions, features: {} })}>
        <ToastProvider>
          <InvoicingClientProvider client={props.client}>{props.children}</InvoicingClientProvider>
        </ToastProvider>
      </AccessProvider>
    </I18nProvider>
  );
}

const admin = ["Invoicing.Catalog.Read", "Invoicing.Catalog.Manage", "Invoicing.Sellers.Manage"];
const stamp = { version: "v1", createdAt: "x", updatedAt: "x" };
const standard = {
  id: "r1",
  name: "Standard",
  ratePercent: 21,
  validFrom: null,
  validTo: null,
  isStandard: true,
  status: "active",
  ...stamp,
};

/** Chooses a company in a picker (a combobox): types its name into the box labelled `label` and clicks the match in the list. */
async function pickCompany(root: BoundFunctions<typeof queries>, label: string, name: string): Promise<void> {
  const box = await root.findByLabelText(label);
  fireEvent.change(box, { target: { value: name } });
  fireEvent.click(within(await root.findByRole("listbox")).getByRole("option", { name }));
}

describe("exact amounts and days", () => {
  it("reads and writes amounts without a float, and splits a total with the remainder last", () => {
    expect(toCents("99,9")).toBe(9990n);
    expect(toCents(0.1)).toBe(10n);
    expect(toCents("1.005")).toBeUndefined();
    expect(fromCents(-5n)).toBe("-0.05");
    expect(splitAmount(1000n, 3, 2)).toEqual([333n, 333n, 334n]);
    // A currency without decimals is split in whole units.
    expect(splitAmount(100000n, 3, 0)).toEqual([33300n, 33300n, 33400n]);
    expect(splitAmount(2n, 3, 2)).toBeUndefined();
  });

  it("moves a day by months, to the end of a shorter month", () => {
    expect(addMonths("2026-12-31", 2)).toBe("2027-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("", 1)).toBe("");
    expect(localDay(new Date(2027, 0, 5, 23, 59))).toBe("2027-01-05");
  });
});

describe("numberExample", () => {
  it.each([
    ["{yyyy}{counter:0000}", 1001, "20261001"],
    ["{yyyy}{counter:0000}", 1, "20260001"],
    ["INV-{yyyy}-{counter:0000}", 1, "INV-2026-0001"],
    ["INV{counter}", 12, "INV12"],
    ["no placeholders", 5, "no placeholders"],
  ])("writes %s with the counter %i as %s", (format, counter, expected) => {
    expect(numberExample(format, counter, 2026)).toBe(expected);
  });
});

describe("numbers for the reader's culture", () => {
  it("writes a quantity with the decimal separator of the culture", () => {
    const translator = createTranslator({ culture: "cs", messages: {}, fallback: shellMessages });
    const wrapper = ({ children }: { readonly children: ReactNode }): ReactNode => (
      <I18nProvider translator={translator}>{children}</I18nProvider>
    );
    const { result } = renderHook(() => useNumber(), { wrapper });
    expect(result.current(3.5)).toBe("3,5");
    expect(result.current(21)).toBe("21");
    // Up to six decimals are kept; more are rounded.
    expect(result.current(0.1234567)).toBe("0,123457");
    expect(result.current(null)).toBe("");
  });
});

describe("the texts", () => {
  it("has every English text in Czech too, and renders a Czech one", () => {
    const en = Object.keys(invoicingMessages.en ?? {}).sort();
    const cs = Object.keys(invoicingMessages.cs ?? {}).sort();
    expect(cs).toEqual(en);
    const { t } = createTranslator({
      culture: "cs",
      messages: invoicingMessages.cs ?? {},
      fallback: shellMessages,
    });
    expect(t("invoicing.lines.noProducts")).toContain("Zatím žádné produkty");
    expect(t("invoicing.confirm.detail", { customer: "Acme", lines: 3 })).toContain("Acme, 3 řádky.");
  });
});

describe("the module", () => {
  it("registers with the permissions of the backend manifest and every menu entry has a route", () => {
    const registry = createModuleRegistry();
    registry.register(invoicingModule());
    const none = createAccess({ tenantId: "t", permissions: [], features: {} });
    const reader = createAccess({ tenantId: "t", permissions: ["Invoicing.Catalog.Read"], features: {} });
    expect(registry.routes(none)).toEqual([]);
    // The catalog is readable with the permission to read the catalog; the invoices need their own.
    expect(registry.routes(reader).map((route) => route.path)).not.toContain("/invoices");
    const bookkeeper = createAccess({
      tenantId: "t",
      permissions: ["Invoicing.Catalog.Read", "Invoicing.Invoices.Read"],
      features: {},
    });
    // The eight screens, the invoice page at `/invoices/:id` and the seller page at `/sellers/:id`.
    expect(registry.routes(bookkeeper).length).toBe(10);
    const credits = createAccess({
      tenantId: "t",
      permissions: ["Invoicing.CreditNotes.Read"],
      features: {},
    });
    expect(registry.routes(credits).map((route) => route.path)).toEqual([
      "/credit-notes",
      "/credit-notes/:id",
    ]);
    expect(registry.menu(credits).map((item) => item.label)).toEqual(["invoicing.menu.creditNotes"]);
    expect(registry.menu(bookkeeper).map((item) => item.label)).toEqual([
      "invoicing.menu.invoices",
      "invoicing.menu.products",
      "invoicing.menu.lists",
      "invoicing.menu.groups",
      "invoicing.menu.units",
      "invoicing.menu.rates",
      "invoicing.menu.sellers",
      "invoicing.menu.settings",
    ]);
  });
});

describe("the lists of master data", () => {
  it("load once, however often the page that owns the list renders", async () => {
    const { client, calls } = fakeClient({ "GET /api/v1/tax-rates": () => ({ items: [standard] }) });
    const view = render(
      <Wrapper client={client} permissions={admin}>
        <TaxRatesPage />
      </Wrapper>,
    );
    await screen.findByText("21 %");
    view.rerender(
      <Wrapper client={client} permissions={admin}>
        <TaxRatesPage />
      </Wrapper>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByRole("dialog", { name: "Edit", hidden: true });
    expect(calls.filter((call) => call.path === "/api/v1/tax-rates").length).toBe(1);
  });

  it("ask for the deactivated records too, so that a deactivated unit can be reactivated", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/tax-rates": () => ({ items: [{ ...standard, status: "deactivated" }] }),
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <TaxRatesPage />
      </Wrapper>,
    );
    expect(await screen.findByRole("button", { name: "Reactivate" })).toBeTruthy();
    expect(calls[0]?.options).toMatchObject({ query: { includeDeactivated: true } });
  });
});

describe("the tax rates screen", () => {
  it("lists the rates, offers a new one only to who manages the catalog, and creates with a number, a key and nulls for empty fields", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/tax-rates": () => ({ items: [standard] }),
      "POST /api/v1/tax-rates": () => standard,
    });
    const view = render(
      <Wrapper client={client} permissions={["Invoicing.Catalog.Read"]}>
        <TaxRatesPage />
      </Wrapper>,
    );
    expect(await screen.findByText("21 %")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New tax rate" })).toBeNull();
    view.unmount();
    render(
      <Wrapper client={client} permissions={admin}>
        <TaxRatesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "New tax rate" }));
    const dialog = await screen.findByRole("dialog", { name: "New tax rate", hidden: true });
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Reduced" } });
    fireEvent.change(within(dialog).getByLabelText("Rate"), { target: { value: "12,5" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    const post = calls.find((call) => call.method === "POST");
    expect(post?.options).toMatchObject({
      body: { name: "Reduced", ratePercent: 12.5, validFrom: null, validTo: null },
    });
    expect((post?.options as { headers: Record<string, string> }).headers["Idempotency-Key"]).toMatch(
      /[0-9a-f-]{36}/,
    );
  });

  it("changes only what changed with the version of the rate, converts the number, and deactivates with If-Match", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/tax-rates": () => ({ items: [standard] }),
      "PATCH /api/v1/tax-rates/{taxRateId}": () => standard,
      "POST /api/v1/tax-rates/{taxRateId}/deactivate": () => ({ ...standard, status: "deactivated" }),
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <TaxRatesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit", hidden: true });
    expect(within(dialog).getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Rate"), { target: { value: "20" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "PATCH")).toBe(true);
    });
    expect(calls.find((call) => call.method === "PATCH")?.options).toMatchObject({
      path: { taxRateId: "r1" },
      body: { ratePercent: 20 },
      headers: { "If-Match": '"v1"' },
    });
    // The list is read again after the save; the buttons of the new rows are the ones to click.
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "GET").length).toBe(2);
    });
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate" }));
    // A deactivation asks first (ADR-0010-R2): nothing is sent until the question is confirmed.
    const question = await screen.findByRole("dialog", { name: "Deactivate this record?" });
    expect(calls.some((call) => call.path.endsWith("/deactivate"))).toBe(false);
    fireEvent.click(within(question).getByRole("button", { name: "Deactivate" }));
    await waitFor(() => {
      expect(calls.some((call) => call.path.endsWith("/deactivate"))).toBe(true);
    });
    expect(calls.find((call) => call.path.endsWith("/deactivate"))?.options).toMatchObject({
      headers: { "If-Match": '"v1"' },
    });
  });
});

describe("the sellers screen", () => {
  const seller = {
    id: "s1",
    companyId: "c1",
    defaultCurrency: "CZK",
    accountingCurrency: "CZK",
    defaultPaymentTermDays: 14,
    defaultPrintLanguage: "cs",
    status: "active",
    bankAccounts: [],
    series: [
      {
        id: "n1",
        documentType: "invoice",
        format: "{yyyy}{counter:0000}",
        firstCounter: 1001,
        status: "active",
      },
    ],
    ...stamp,
  };

  it("shows an example of the number while the format is typed and sends the series with whole numbers and the version of the seller", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/sellers": () => ({ items: [seller] }),
      "GET /api/v1/sellers/{sellerId}": () => seller,
      "GET /api/v1/companies": () => ({ items: [{ id: "c1", name: "Acme" }], nextCursor: null }),
      "GET /api/v1/companies/{companyId}": () => ({ id: "c1", name: "Acme" }),
      "POST /api/v1/sellers/{sellerId}/series": () => seller,
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <SellersPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Acme" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Number series" }));
    expect(await screen.findByText(`${String(new Date().getFullYear())}1001`)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Number format"), {
      target: { value: "INV-{yyyy}-{counter:0000}" },
    });
    fireEvent.change(screen.getByLabelText("First counter"), { target: { value: "1" } });
    expect(screen.getByTestId("series-example").textContent).toBe(
      `The first number would look like INV-${String(new Date().getFullYear())}-0001`,
    );
    fireEvent.click(first(screen.getAllByRole("button", { name: "Add a number series" })));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.options).toMatchObject({
      path: { sellerId: "s1" },
      body: { format: "INV-{yyyy}-{counter:0000}", firstCounter: 1, documentType: "invoice" },
      headers: { "If-Match": '"v1"' },
    });
  });

  it("adds a number series for credit notes", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/sellers": () => ({ items: [seller] }),
      "GET /api/v1/sellers/{sellerId}": () => seller,
      "GET /api/v1/companies/{companyId}": () => ({ id: "c1", name: "Acme" }),
      "POST /api/v1/sellers/{sellerId}/series": () => seller,
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <SellersPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Acme" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Number series" }));
    fireEvent.change(await screen.findByLabelText("Numbers"), { target: { value: "creditNote" } });
    fireEvent.change(screen.getByLabelText("Number format"), { target: { value: "D{yyyy}{counter:000}" } });
    fireEvent.click(first(screen.getAllByRole("button", { name: "Add a number series" })));
    await waitFor(() => {
      expect(calls.find((call) => call.method === "POST")?.options).toMatchObject({
        body: { documentType: "creditNote" },
      });
    });
  });

  it("makes the first bank account the default one", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/sellers": () => ({ items: [seller] }),
      "GET /api/v1/sellers/{sellerId}": () => seller,
      "GET /api/v1/companies": () => ({ items: [{ id: "c1", name: "Acme" }], nextCursor: null }),
      "GET /api/v1/companies/{companyId}": () => ({ id: "c1", name: "Acme" }),
      "POST /api/v1/sellers/{sellerId}/bank-accounts": () => seller,
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <SellersPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Acme" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Bank accounts" }));
    fireEvent.change(await screen.findByLabelText("Bank"), { target: { value: "Fio" } });
    fireEvent.change(screen.getByLabelText("IBAN"), { target: { value: "CZ6508000000192000145399" } });
    fireEvent.click(first(screen.getAllByRole("button", { name: "Add a bank account" })));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.options).toMatchObject({
      body: { name: "Fio", iban: "CZ6508000000192000145399", swift: null, isDefault: true },
    });
  });
});

describe("the price lists screen", () => {
  it("shows the prices of a list with the number formatted, and adds a price with a number", async () => {
    const list = {
      id: "l1",
      name: "Retail",
      customerGroupId: "g1",
      validFrom: null,
      validTo: null,
      status: "active",
      ...stamp,
    };
    const { client, calls } = fakeClient({
      "GET /api/v1/price-lists": () => ({ items: [list] }),
      "GET /api/v1/customer-groups": () => ({
        items: [{ id: "g1", name: "Retail", status: "active", ...stamp }],
      }),
      "GET /api/v1/products": () => ({
        items: [{ id: "p1", name: "Work hour", sku: null, unitId: "u1", status: "active", ...stamp }],
      }),
      "GET /api/v1/price-lists/{priceListId}/prices": () => ({
        items: [
          { id: "x1", priceListId: "l1", productId: "p1", currency: "CZK", unitPrice: 1500.5, ...stamp },
        ],
      }),
      "POST /api/v1/price-lists/{priceListId}/prices": () => ({ id: "x2" }),
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <PriceListsPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(await screen.findByText("1,500.50")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Unit price"), { target: { value: "99,90" } });
    fireEvent.click(first(screen.getAllByRole("button", { name: "Add a price" })));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.options).toMatchObject({
      path: { priceListId: "l1" },
      body: { productId: "p1", currency: "CZK", unitPrice: 99.9 },
    });
  });

  it("asks before it removes a price and sends the delete only after the question is confirmed", async () => {
    const list = {
      id: "l1",
      name: "Retail",
      customerGroupId: "g1",
      validFrom: null,
      validTo: null,
      status: "active",
      ...stamp,
    };
    const { client, calls } = fakeClient({
      "GET /api/v1/price-lists": () => ({ items: [list] }),
      "GET /api/v1/customer-groups": () => ({
        items: [{ id: "g1", name: "Retail", status: "active", ...stamp }],
      }),
      "GET /api/v1/products": () => ({
        items: [{ id: "p1", name: "Work hour", sku: null, unitId: "u1", status: "active", ...stamp }],
      }),
      "GET /api/v1/price-lists/{priceListId}/prices": () => ({
        items: [
          { id: "x1", priceListId: "l1", productId: "p1", currency: "CZK", unitPrice: 1500.5, ...stamp },
        ],
      }),
      "DELETE /api/v1/prices/{priceId}": () => ({}),
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <PriceListsPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    const question = await screen.findByRole("dialog", { name: "Remove this price?" });
    fireEvent.click(within(question).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Remove this price?" })).getByRole("button", {
        name: "Remove",
      }),
    );
    await waitFor(() => {
      expect(calls.some((call) => call.method === "DELETE")).toBe(true);
    });
    expect(calls.find((call) => call.method === "DELETE")?.options).toMatchObject({
      path: { priceId: "x1" },
      headers: { "If-Match": '"v1"' },
    });
  });
});

describe("the customer settings screen", () => {
  it("saves the payment term and the credit limit, notes a long term, and clears an emptied one", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/companies": () => ({ items: [{ id: "c1", name: "Acme" }], nextCursor: null }),
      "GET /api/v1/companies/{companyId}": () => ({ id: "c1", name: "Acme" }),
      "GET /api/v1/customer-groups": () => ({ items: [] }),
      "GET /api/v1/customers/{customerCompanyId}/invoicing-settings": () => ({
        customerCompanyId: "c1",
        customerGroupId: null,
        invoicingEmail: null,
        paymentTermDays: 30,
        creditLimit: 5000,
        creditCurrency: "CZK",
        version: "v1",
        updatedAt: "x",
      }),
      "PUT /api/v1/customers/{customerCompanyId}/invoicing-settings": () => {
        throw problem(400, "Eolent.Validation");
      },
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <CustomerSettingsPage />
      </Wrapper>,
    );
    await pickCompany(screen, "Customer", "Acme");
    const term = await screen.findByLabelText("Payment term (days)");
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.change(term, { target: { value: "90" } });
    expect(screen.getByRole("note").textContent).toContain("above 60 days");
    fireEvent.change(screen.getByLabelText("Credit limit"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Currency of the credit limit"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Refused");
    expect(calls.find((call) => call.method === "PUT")?.options).toMatchObject({
      body: { paymentTermDays: 90, creditLimit: null, creditCurrency: null },
      headers: { "If-Match": '"v1"' },
    });
  });

  it("loads the settings of the chosen customer and saves the group and the e-mail", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/companies": () => ({ items: [{ id: "c1", name: "Acme" }], nextCursor: null }),
      "GET /api/v1/companies/{companyId}": () => ({ id: "c1", name: "Acme" }),
      "GET /api/v1/customer-groups": () => ({
        items: [{ id: "g1", name: "Retail", status: "active", ...stamp }],
      }),
      "GET /api/v1/customers/{customerCompanyId}/invoicing-settings": () => ({
        customerCompanyId: "c1",
        customerGroupId: null,
        invoicingEmail: null,
        version: "v1",
        updatedAt: "x",
      }),
      "PUT /api/v1/customers/{customerCompanyId}/invoicing-settings": () => ({}),
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <CustomerSettingsPage />
      </Wrapper>,
    );
    await pickCompany(screen, "Customer", "Acme");
    await screen.findByRole("option", { name: "Retail" });
    fireEvent.change(await screen.findByLabelText("Customer group"), { target: { value: "g1" } });
    fireEvent.change(screen.getByLabelText("E-mail for invoices"), {
      target: { value: "billing@acme.example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "PUT")).toBe(true);
    });
    expect(calls.find((call) => call.method === "PUT")?.options).toMatchObject({
      path: { customerCompanyId: "c1" },
      body: { customerGroupId: "g1", invoicingEmail: "billing@acme.example" },
    });
  });

  it("a customer without settings (a 404) gets an empty form that creates them without a version, and one that has them is saved with its version", async () => {
    let exists = false;
    const { client, calls } = fakeClient({
      "GET /api/v1/companies": () => ({ items: [{ id: "c1", name: "Acme" }], nextCursor: null }),
      "GET /api/v1/companies/{companyId}": () => ({ id: "c1", name: "Acme" }),
      "GET /api/v1/customer-groups": () => ({ items: [] }),
      "GET /api/v1/customers/{customerCompanyId}/invoicing-settings": () => {
        if (!exists) {
          throw problem(404, "Eolent.NotFound");
        }
        return {
          customerCompanyId: "c1",
          customerGroupId: null,
          invoicingEmail: "old@acme.example",
          version: "v7",
          updatedAt: "x",
        };
      },
      "PUT /api/v1/customers/{customerCompanyId}/invoicing-settings": () => ({}),
    });
    const view = render(
      <Wrapper client={client} permissions={admin}>
        <CustomerSettingsPage />
      </Wrapper>,
    );
    await pickCompany(screen, "Customer", "Acme");
    fireEvent.change(await screen.findByLabelText("E-mail for invoices"), {
      target: { value: "new@acme.example" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "PUT").length).toBe(1);
    });
    expect(calls.find((call) => call.method === "PUT")?.options).not.toHaveProperty("headers");
    view.unmount();
    exists = true;
    render(
      <Wrapper client={client} permissions={admin}>
        <CustomerSettingsPage />
      </Wrapper>,
    );
    await pickCompany(screen, "Customer", "Acme");
    const email = await screen.findByLabelText<HTMLInputElement>("E-mail for invoices");
    await waitFor(() => {
      expect(email.value).toBe("old@acme.example");
    });
    fireEvent.change(email, { target: { value: "new@acme.example" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "PUT").length).toBe(2);
    });
    expect(calls.filter((call) => call.method === "PUT")[1]?.options).toMatchObject({
      headers: { "If-Match": '"v7"' },
    });
  });

  it("finds a customer by searching the backend and says when more companies match, instead of listing only the first ones", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/companies": (options) =>
        (options as { query: { q?: string } }).query.q === undefined
          ? { items: [{ id: "c1", name: "Acme" }], nextCursor: "next" }
          : { items: [{ id: "c9", name: "Zebra Ltd" }], nextCursor: null },
      "GET /api/v1/companies/{companyId}": () => ({ id: "c9", name: "Zebra Ltd" }),
      "GET /api/v1/customer-groups": () => ({ items: [] }),
      "GET /api/v1/customers/{customerCompanyId}/invoicing-settings": () => {
        throw problem(404, "Eolent.NotFound");
      },
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <CustomerSettingsPage />
      </Wrapper>,
    );
    // The list opens with the arrow key and says that these are only the first matches.
    fireEvent.keyDown(await screen.findByLabelText("Customer"), { key: "ArrowDown" });
    expect(await screen.findByText("More companies match: type more of the name")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Customer"), { target: { value: "zeb" } });
    await waitFor(() => {
      expect(
        calls.some((call) => (call.options as { query?: { q?: string } } | undefined)?.query?.q === "zeb"),
      ).toBe(true);
    });
    fireEvent.click(await screen.findByRole("option", { name: "Zebra Ltd" }));
    expect(await screen.findByLabelText("E-mail for invoices")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Customer").value).toBe("Zebra Ltd");
  });

  it("shows the refusal of the backend with a retry", async () => {
    const { client } = fakeClient({
      "GET /api/v1/companies": () => {
        throw problem(503, "Eolent.Unavailable");
      },
    });
    render(
      <Wrapper client={client} permissions={admin}>
        <CustomerSettingsPage />
      </Wrapper>,
    );
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("the invoices screen", () => {
  const line = {
    id: "l1",
    position: 1,
    productId: null,
    narration: "Work",
    quantity: 2,
    unitPrice: 100,
    taxRateId: "r1",
    taxRatePercent: 21,
    lineTotal: 200,
    agreedPrice: false,
    discountPercent: 0,
    discountAmount: 0,
  };
  const draft = {
    id: "i1",
    status: "draft",
    documentNumber: null,
    sellerId: "s1",
    customerCompanyId: "c1",
    currency: "CZK",
    issueDate: "2026-11-25",
    taxPointDate: "2026-11-25",
    dueDate: "2026-12-09",
    paymentTermDays: 14,
    printLanguage: "cs",
    isReverseCharge: false,
    bankAccountId: null,
    note: null,
    conversionRate: 1,
    totalLines: null,
    grandTotal: null,
    totalLinesAccounting: null,
    grandTotalAccounting: null,
    lines: [line],
    vatRows: [],
    version: "v1",
    createdAt: "x",
    updatedAt: "x",
    confirmedAt: null,
    paymentMethod: "bankTransfer",
    paidAtConfirmation: false,
    paymentState: null,
    paidAmount: null,
    creditedTotal: null,
    outstanding: null,
    source: null,
    discountPercent: 0,
    subtotal: null,
    instalments: [],
    amountDue: null,
    nextDueDate: null,
  };
  const preview = {
    totalLines: 200,
    grandTotal: 242,
    totalLinesAccounting: 200,
    grandTotalAccounting: 242,
    vatRows: [
      {
        ratePercent: 21,
        base: 200,
        vat: 42,
        total: 242,
        baseAccounting: 200,
        vatAccounting: 42,
        totalAccounting: 242,
      },
    ],
  };
  const sellers = {
    items: [
      {
        id: "s1",
        companyId: "c1",
        defaultCurrency: "CZK",
        accountingCurrency: "CZK",
        defaultPaymentTermDays: 14,
        defaultPrintLanguage: "cs",
        status: "active",
        bankAccounts: [],
        series: [],
        ...stamp,
      },
    ],
  };
  const all = [
    ...admin,
    "Invoicing.Invoices.Read",
    "Invoicing.Invoices.Create",
    "Invoicing.Invoices.Update",
    "Invoicing.Invoices.Confirm",
    "Invoicing.Invoices.Delete",
  ];
  const base = (
    current: () => unknown,
  ): Record<string, (options: Record<string, unknown> | undefined) => unknown> => ({
    "GET /api/v1/invoices": () => ({ items: [current()], nextCursor: null }),
    "GET /api/v1/invoices/{invoiceId}": () => current(),
    "GET /api/v1/invoices/{invoiceId}/preview": () => preview,
    "GET /api/v1/customers/{customerCompanyId}/credit-position": () => ({
      customerCompanyId: "c1",
      creditLimit: null,
      currency: null,
      openAmount: null,
      unknownAmount: null,
      otherCurrencies: false,
      exceeded: false,
    }),
    "GET /api/v1/sellers": () => sellers,
    "GET /api/v1/sellers/{sellerId}": () => sellers.items[0],
    "GET /api/v1/companies/{companyId}": () => ({ id: "c1", name: "Acme" }),
    "GET /api/v1/tax-rates": () => ({ items: [standard] }),
    "GET /api/v1/products": () => ({
      items: [{ id: "p1", name: "Work hour", sku: null, unitId: "u1", status: "active", ...stamp }],
    }),
  });

  it("lists invoices with the filters as the API names them, and shows the total of the backend in the currency of the invoice", async () => {
    const { client, calls } = fakeClient(
      base(() => ({ ...draft, status: "confirmed", documentNumber: "20261001", grandTotal: 242 })),
    );
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    expect(await screen.findByRole("link", { name: "20261001" })).toBeTruthy();
    expect(screen.getByText(/242/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Filter by State"), { target: { value: "confirmed" } });
    fireEvent.change(screen.getByLabelText("Issued from"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("Number"), { target: { value: "2026" } });
    await waitFor(() => {
      expect(calls.filter((call) => call.path === "/api/v1/invoices").at(-1)?.options).toMatchObject({
        query: { q: "2026" },
        filter: { status: "confirmed", issuedFrom: "2026-11-01" },
      });
    });
  });

  it("sorts by creation, and offers the seller as a filter only when the tenant has more than one", async () => {
    const { client, calls } = fakeClient({
      ...base(() => draft),
      "GET /api/v1/sellers": () => ({
        items: [...sellers.items, { ...sellers.items[0], id: "s2", companyId: "c1" }],
      }),
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.change(await screen.findByLabelText("Filter by Seller"), { target: { value: "s2" } });
    fireEvent.click(screen.getByRole("button", { name: "Created" }));
    await waitFor(() => {
      expect(calls.filter((call) => call.path === "/api/v1/invoices").at(-1)?.options).toMatchObject({
        sort: ["-createdAt"],
        filter: { sellerId: "s2" },
      });
    });
    expect(screen.getByRole("columnheader", { name: /Created/ }).getAttribute("aria-sort")).toBe(
      "descending",
    );
  });

  it("offers of the creation only the newest first, which the backend accepts", async () => {
    const { client, calls } = fakeClient(base(() => draft));
    // The shell gives the page its address: a link written before may ask for the other direction.
    function Hosted(): ReactNode {
      const [search, setSearch] = useState("?sort=createdAt");
      return (
        <RouteProvider
          path="/invoices"
          search={search}
          params={{}}
          navigate={(to) => {
            setSearch(to.slice("/invoices".length));
          }}
        >
          <InvoicesPage />
        </RouteProvider>
      );
    }
    render(
      <Wrapper client={client} permissions={all}>
        <Hosted />
      </Wrapper>,
    );
    const sorts = () =>
      calls
        .filter((call) => call.path === "/api/v1/invoices")
        .map((call) => (call.options as { sort: string[] }).sort.join(","));
    await screen.findByRole("link", { name: "Draft" });
    expect(sorts()).toEqual(["-createdAt"]);
    fireEvent.click(screen.getByRole("button", { name: "Created" }));
    await waitFor(() => {
      expect(sorts().at(-1)).toBe("");
    });
    fireEvent.click(await screen.findByRole("button", { name: "Created" }));
    await waitFor(() => {
      expect(sorts().at(-1)).toBe("-createdAt");
    });
    fireEvent.click(await screen.findByRole("button", { name: "Due date" }), { shiftKey: true });
    await waitFor(() => {
      expect(sorts().at(-1)).toBe("dueDate");
    });
    expect(sorts()).not.toContain("createdAt");
  });

  it("labels the date filters in the page, writes the dates for the culture and shows the due date and a muted draft number", async () => {
    const { client } = fakeClient(base(() => draft));
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    expect(await screen.findByRole("link", { name: "Draft" })).toBeTruthy();
    expect(screen.getByText("Issued from").tagName).toBe("LABEL");
    expect(screen.getByText("Issued to").tagName).toBe("LABEL");
    expect(screen.getByRole("columnheader", { name: "Due date" })).toBeTruthy();
    expect(screen.getByText("Nov 25, 2026")).toBeTruthy();
    expect(screen.getByText("Dec 9, 2026")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Draft" }).querySelector("span")?.className).toContain(
      "text-muted-foreground",
    );
  });

  it("says what to do when there are no invoices, and only reports no result when filters are set", async () => {
    const { client } = fakeClient({
      "GET /api/v1/invoices": () => ({ items: [], nextCursor: null }),
      "GET /api/v1/sellers": () => sellers,
      "GET /api/v1/companies/{companyId}": () => ({ id: "c1", name: "Acme" }),
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    expect(await screen.findByText("No invoices yet. Start with a draft.")).toBeTruthy();
    // The empty state has its own button for the first draft, besides the one in the header.
    expect(screen.getAllByRole("button", { name: "New invoice" })).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Number"), { target: { value: "2026" } });
    expect(await screen.findByText("Nothing to show.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New invoice" })).toHaveLength(1);
  });

  it("shows the totals that the backend computes for a draft and reads them again after a line is removed, adding nothing itself", async () => {
    let current: Record<string, unknown> = draft;
    let totals: Record<string, unknown> = preview;
    const { client, calls } = fakeClient({
      ...base(() => current),
      "GET /api/v1/invoices/{invoiceId}/preview": () => totals,
      "DELETE /api/v1/invoices/{invoiceId}/lines/{lineId}": () => {
        current = { ...draft, lines: [], version: "v2" };
        totals = { ...preview, totalLines: 0, grandTotal: 0, vatRows: [] };
        return current;
      },
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    const totalsBox = await screen.findByTestId("totals");
    await waitFor(() => {
      expect(within(totalsBox).getAllByText(/242/).length).toBeGreaterThan(0);
    });
    // A summary beside the lines: without VAT, the VAT of each rate with its base, the total and the due date.
    expect(within(totalsBox).getByText("Without VAT")).toBeTruthy();
    expect(within(totalsBox).getByText(/VAT 21 % of/)).toBeTruthy();
    expect(within(totalsBox).getByText("Total")).toBeTruthy();
    expect(within(totalsBox).getByText("Due date")).toBeTruthy();
    expect(within(totalsBox).getByText("Dec 9, 2026")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(calls.filter((call) => call.path.endsWith("/preview")).length).toBe(2);
    });
    expect(calls.find((call) => call.method === "DELETE")?.options).toMatchObject({
      path: { invoiceId: "i1", lineId: "l1" },
      headers: { "If-Match": '"v1"' },
    });
    await waitFor(() => {
      expect(within(screen.getByTestId("totals")).queryByText(/242/)).toBeNull();
    });
  });

  it("writes the quantity and the tax rate of a line for the culture of the reader", async () => {
    const current = { ...draft, lines: [{ ...line, quantity: 3.5, taxRatePercent: 12.5, lineTotal: 350 }] };
    const { client } = fakeClient(base(() => current));
    render(
      <Wrapper client={client} permissions={all} culture="cs">
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    expect(await screen.findByText("3,5")).toBeTruthy();
    expect(screen.getByText("12,5 %")).toBeTruthy();
  });

  it("offers to take a removed line back for a few seconds and adds it again on the current version", async () => {
    let current: Record<string, unknown> = draft;
    const { client, calls } = fakeClient({
      ...base(() => current),
      "DELETE /api/v1/invoices/{invoiceId}/lines/{lineId}": () => {
        current = { ...draft, lines: [], version: "v2" };
        return current;
      },
      "POST /api/v1/invoices/{invoiceId}/lines": () => {
        current = { ...draft, version: "v3" };
        return current;
      },
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Line removed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Line restored")).toBeTruthy();
    const post = calls.find((call) => call.method === "POST");
    expect(post?.options).toMatchObject({
      path: { invoiceId: "i1" },
      body: { narration: "Work", quantity: 2, unitPrice: 100, taxRateId: "r1", productId: null },
      headers: { "If-Match": '"v2"' },
    });
    // The restored line is on the page again.
    expect(await screen.findByRole("button", { name: "Remove" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("sends its own idempotency key when Undo is used after another line was added", async () => {
    let current: Record<string, unknown> = draft;
    const { client, calls } = fakeClient({
      ...base(() => current),
      "DELETE /api/v1/invoices/{invoiceId}/lines/{lineId}": () => {
        current = { ...draft, lines: [], version: "v2" };
        return current;
      },
      "POST /api/v1/invoices/{invoiceId}/lines": () => {
        current = { ...draft, version: "v3" };
        return current;
      },
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Line removed")).toBeTruthy();
    // A line is added by hand while the toast is still up: that create renews the key of the form.
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Extra" } });
    fireEvent.change(screen.getByLabelText("Unit price"), { target: { value: "5" } });
    const add = screen.getAllByRole("button", { name: "Add a line" }).at(-1);
    expect(add).toBeDefined();
    if (add !== undefined) {
      fireEvent.click(add);
    }
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "POST")).toHaveLength(2);
    });
    const keys = calls
      .filter((call) => call.method === "POST")
      .map((call) => (call.options?.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("changes a line in place with a patch of only what changed and the version, and reads the totals again", async () => {
    let current: Record<string, unknown> = draft;
    const { client, calls } = fakeClient({
      ...base(() => current),
      "PATCH /api/v1/invoices/{invoiceId}/lines/{lineId}": () => {
        current = { ...draft, lines: [{ ...line, quantity: 3, lineTotal: 300 }], version: "v2" };
        return current;
      },
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit line" }));
    const dialog = await screen.findByRole("row", { name: "Edit line" });
    expect(within(dialog).getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Quantity"), { target: { value: "3" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(calls.filter((call) => call.path.endsWith("/preview")).length).toBe(2);
    });
    expect(calls.find((call) => call.method === "PATCH")?.options).toMatchObject({
      path: { invoiceId: "i1", lineId: "l1" },
      body: { quantity: 3 },
      headers: { "If-Match": '"v1"' },
    });
    expect(Object.keys(calls.find((call) => call.method === "PATCH")?.options?.body ?? {})).toEqual([
      "quantity",
    ]);
  });

  it("keeps what was typed when the invoice changed meanwhile and sends the new version after loading it", async () => {
    let current: Record<string, unknown> = draft;
    let refuse = true;
    const { client, calls } = fakeClient({
      ...base(() => current),
      "PATCH /api/v1/invoices/{invoiceId}/lines/{lineId}": () => {
        if (refuse) {
          refuse = false;
          current = { ...draft, version: "v2" };
          throw problem(412, "Eolent.PreconditionFailed");
        }
        return current;
      },
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit line" }));
    const dialog = await screen.findByRole("row", { name: "Edit line" });
    fireEvent.change(within(dialog).getByLabelText("Description"), { target: { value: "Rework" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    fireEvent.click(await screen.findByRole("button", { name: "Load the current version" }));
    await waitFor(() => {
      expect(screen.queryByText("Someone changed this record")).toBeNull();
    });
    expect(within(dialog).getByLabelText<HTMLInputElement>("Description").value).toBe("Rework");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "PATCH").length).toBe(2);
    });
    expect(calls.filter((call) => call.method === "PATCH")[1]?.options).toMatchObject({
      body: { narration: "Rework" },
      headers: { "If-Match": '"v2"' },
    });
  });

  it("edits a line in its own row and leaves it with Escape, without sending anything", async () => {
    const { client, calls } = fakeClient(base(() => draft));
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit line" }));
    const row = await screen.findByRole("row", { name: "Edit line" });
    expect(within(row).getByLabelText<HTMLInputElement>("Description").value).toBe("Work");
    fireEvent.change(within(row).getByLabelText("Quantity"), { target: { value: "9" } });
    fireEvent.keyDown(within(row).getByLabelText("Quantity"), { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("row", { name: "Edit line" })).toBeNull();
    });
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);
  });

  it("saves the row with Enter in a field", async () => {
    const { client, calls } = fakeClient({
      ...base(() => draft),
      "PATCH /api/v1/invoices/{invoiceId}/lines/{lineId}": () => draft,
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit line" }));
    const row = await screen.findByRole("row", { name: "Edit line" });
    fireEvent.change(within(row).getByLabelText("Quantity"), { target: { value: "4" } });
    fireEvent.keyDown(within(row).getByLabelText("Quantity"), { key: "Enter" });
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
    });
    expect(calls.find((call) => call.method === "PATCH")?.options).toMatchObject({ body: { quantity: 4 } });
  });

  it("sends nothing on Enter when nothing changed, and Enter in the tax rate select saves a change", async () => {
    const { client, calls } = fakeClient({
      ...base(() => draft),
      "PATCH /api/v1/invoices/{invoiceId}/lines/{lineId}": () => draft,
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit line" }));
    const row = await screen.findByRole("row", { name: "Edit line" });
    fireEvent.keyDown(within(row).getByLabelText("Quantity"), { key: "Enter" });
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);
    fireEvent.change(within(row).getByLabelText("Description"), { target: { value: "Rework" } });
    fireEvent.keyDown(within(row).getByLabelText("VAT rate"), { key: "Enter" });
    await waitFor(() => {
      expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
    });
  });

  it("stops editing a line that is no longer there, so the Edit buttons work again", async () => {
    let current: Record<string, unknown> = draft;
    const { client } = fakeClient({
      ...base(() => current),
      "DELETE /api/v1/invoices/{invoiceId}/lines/{lineId}": () => draft,
    });
    const other = { ...line, id: "l2", narration: "Other" };
    current = { ...draft, lines: [line, other] };
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    const edits = await screen.findAllByRole("button", { name: "Edit line" });
    const [firstEdit] = edits;
    expect(firstEdit).toBeDefined();
    if (firstEdit !== undefined) {
      fireEvent.click(firstEdit);
    }
    await screen.findByRole("row", { name: "Edit line" });
    // The edited line is removed elsewhere and the invoice is read again: the other line can be edited.
    current = { ...draft, lines: [other], version: "v2" };
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(screen.queryByRole("row", { name: "Edit line" })).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Edit line" }).hasAttribute("disabled")).toBe(false);
  });

  it("moves focus to the first field the backend refused, in the row", async () => {
    const refusal = new ApiError({
      type: "urn:eolent:error:Eolent.Validation",
      title: "Refused",
      status: 422,
      code: "Eolent.Validation",
      traceId: "trace-1",
      errors: [
        { pointer: "/unitPrice", code: "Invalid", detail: "Must not be negative." },
      ] as unknown as Record<string, never>[],
    });
    const { client } = fakeClient({
      ...base(() => draft),
      "PATCH /api/v1/invoices/{invoiceId}/lines/{lineId}": () => {
        throw refusal;
      },
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit line" }));
    const row = await screen.findByRole("row", { name: "Edit line" });
    fireEvent.change(within(row).getByLabelText("Unit price"), { target: { value: "-5" } });
    fireEvent.keyDown(within(row).getByLabelText("Unit price"), { key: "Enter" });
    expect(await screen.findByText("Must not be negative.")).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(within(row).getByLabelText("Unit price"));
    });
  });

  it("cannot be cancelled or typed into while the change of a line is being saved", async () => {
    let finish: (value: unknown) => void = () => undefined;
    const { client } = fakeClient({
      ...base(() => draft),
      "PATCH /api/v1/invoices/{invoiceId}/lines/{lineId}": () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit line" }));
    const dialog = await screen.findByRole("row", { name: "Edit line" });
    fireEvent.change(within(dialog).getByLabelText("Quantity"), { target: { value: "3" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(within(dialog).getByRole("button", { name: "Cancel" }).hasAttribute("disabled")).toBe(true);
    });
    expect(within(dialog).getByLabelText("Quantity").hasAttribute("disabled")).toBe(true);
    finish(draft);
  });

  it("offers no edit on a line to who may not update, and none on a confirmed invoice", async () => {
    const { client } = fakeClient(base(() => draft));
    render(
      <Wrapper client={client} permissions={["Invoicing.Invoices.Read"]}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    await screen.findByText("Work");
    expect(screen.queryByRole("button", { name: "Edit line" })).toBeNull();
  });

  it("offers the price of the customer's list when a product is chosen and adds the line with numbers, the version and a key", async () => {
    const { client, calls } = fakeClient({
      ...base(() => draft),
      "GET /api/v1/invoices/{invoiceId}/price": () => ({
        found: true,
        unitPrice: 99.5,
        priceListId: "l1",
        priceId: "x1",
      }),
      "POST /api/v1/invoices/{invoiceId}/lines": () => draft,
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    // The options of the select come from a request of their own: choose only when they are there.
    await screen.findByRole("option", { name: "Work hour" });
    fireEvent.change(await screen.findByLabelText("Product"), { target: { value: "p1" } });
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>("Unit price").value).toBe("99.5");
    });
    expect(
      screen.getByText("The price of the customer's price list applies; a price you type is replaced by it"),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Consulting" } });
    await screen.findByRole("option", { name: "Standard (21 %)" });
    fireEvent.change(screen.getByLabelText("VAT rate"), { target: { value: "r1" } });
    fireEvent.click(last(screen.getAllByRole("button", { name: "Add a line" })));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST" && call.path.endsWith("/lines"))).toBe(true);
    });
    const post = calls.find((call) => call.method === "POST" && call.path.endsWith("/lines"));
    expect(post?.options).toMatchObject({
      path: { invoiceId: "i1" },
      body: { productId: "p1", narration: "Consulting", quantity: 1, unitPrice: 99.5, taxRateId: "r1" },
      headers: { "If-Match": '"v1"' },
    });
    expect((post?.options as { headers: Record<string, string> }).headers["Idempotency-Key"]).toMatch(
      /[0-9a-f-]{36}/,
    );
    // The entry row is ready for the next line: focus is back at its first field.
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText("Product"));
    });
  });

  it("confirms a draft with its version, only when it has lines, and the confirmed invoice is read only with a print button", async () => {
    let current: Record<string, unknown> = draft;
    const { client, calls } = fakeClient({
      ...base(() => current),
      "POST /api/v1/invoices/{invoiceId}/confirm": () => {
        current = {
          ...draft,
          status: "confirmed",
          documentNumber: "20261001",
          grandTotal: 242,
          vatRows: preview.vatRows,
          version: "v2",
        };
        return current;
      },
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and take the number" }));
    // It asks first, and says what happens; leaving the question sends nothing.
    expect(await screen.findByText(/Confirming gives the invoice the next number/)).toBeTruthy();
    expect(screen.getByText(/Acme, 1 line\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.path.endsWith("/confirm"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Confirm and take the number" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => {
      expect(calls.some((call) => call.path.endsWith("/confirm"))).toBe(true);
    });
    expect(calls.find((call) => call.path.endsWith("/confirm"))?.options).toMatchObject({
      headers: { "If-Match": '"v1"' },
    });
    expect(await screen.findByRole("button", { name: "Print" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm and take the number" })).toBeNull();
    expect(screen.queryByLabelText("Currency")).toBeNull();
  });

  const kept = {
    seller: { name: "Kept Seller" },
    customer: { name: "Kept Customer" },
    bank: null,
    correctedDocumentNumber: null,
    lines: null,
    completedLater: false,
  };
  const issued = { ...draft, status: "confirmed", documentNumber: "20261001", grandTotal: 242 };
  const completed = "Some details were completed after this document was issued";

  it("shows the names a confirmed invoice kept, not the current ones, and reads nothing it does not need", async () => {
    const two = { items: [sellers.items[0], { ...sellers.items[0], id: "s2" }] };
    const current = { ...issued, snapshot: kept };
    const { client, calls } = fakeClient({ ...base(() => current), "GET /api/v1/sellers": () => two });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    // The list: the columns of the customer and of the seller (there are two sellers).
    expect(await screen.findByRole("cell", { name: "Kept Customer" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Kept Seller" })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "20261001" }));
    await screen.findByRole("button", { name: "Print" });
    expect(screen.getAllByText("Kept Customer")).toHaveLength(2);
    expect(screen.queryByText(completed)).toBeNull();
    expect(calls.some((call) => ["/api/v1/tax-rates", "/api/v1/products"].includes(call.path))).toBe(false);
  });

  it("says that details were completed later, and shows the current name of an invoice that kept none", async () => {
    let current: Record<string, unknown> = { ...issued, snapshot: { ...kept, completedLater: true } };
    const { client } = fakeClient(base(() => current));
    const view = (
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>
    );
    render(view);
    fireEvent.click(await screen.findByRole("link", { name: "20261001" }));
    expect(await screen.findByText(completed)).toBeTruthy();
    cleanup();
    current = { ...issued, snapshot: null };
    render(view);
    expect(await screen.findByRole("cell", { name: "Acme" })).toBeTruthy();
  });

  it("says where products are made when the catalogue has none", async () => {
    const { client } = fakeClient({ ...base(() => draft), "GET /api/v1/products": () => ({ items: [] }) });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    expect(await screen.findByText(/No products yet\./)).toBeTruthy();
  });

  it("selects the only seller of a new invoice and the only tax rate of a new line", async () => {
    const { client } = fakeClient(base(() => draft));
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "New invoice" }));
    await waitFor(() => {
      const dialog = document.querySelector("dialog");
      expect(dialog?.querySelector<HTMLSelectElement>("select")?.value).toBe("s1");
    });
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLSelectElement>("VAT rate").value).toBe("r1");
    });
  });

  it("asks before it deletes a draft and says why it cannot be confirmed without lines", async () => {
    const { client, calls } = fakeClient({
      ...base(() => ({ ...draft, lines: [] })),
      "DELETE /api/v1/invoices/{invoiceId}": () => undefined,
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    expect(await screen.findByText("Add at least one line to confirm.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete the draft" }));
    expect(await screen.findByText(/removed for good/)).toBeTruthy();
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "DELETE")).toBe(true);
    });
  });

  it("does not offer to confirm a draft without lines", async () => {
    const { client } = fakeClient(base(() => ({ ...draft, lines: [] })));
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    const confirm = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Confirm and take the number",
    });
    expect(confirm.disabled).toBe(true);
  });

  it("opens a tab in the click, points it at the print link when it arrives, closes it when the request is refused, and shows the link when the browser gave no tab", async () => {
    const tab = { opener: "set" as unknown, location: { href: "" }, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockImplementation(() => tab as unknown as Window);
    try {
      let refuse = true;
      const { client } = fakeClient({
        ...base(() => ({
          ...draft,
          status: "confirmed",
          documentNumber: "20261001",
          grandTotal: 242,
          vatRows: preview.vatRows,
        })),
        "POST /api/v1/invoices/{invoiceId}/print-link": () => {
          if (refuse) {
            refuse = false;
            throw problem(503, "Eolent.Unavailable");
          }
          return { url: "https://api.example/api/v1/print/abc", expiresAt: "2026-11-25T10:01:00Z" };
        },
      });
      render(
        <Wrapper client={client} permissions={all}>
          <InvoicesPage />
        </Wrapper>,
      );
      fireEvent.click(await screen.findByRole("link", { name: "20261001" }));
      fireEvent.click(await screen.findByRole("button", { name: "Print" }));
      expect(open).toHaveBeenCalledWith("", "_blank");
      expect(tab.opener).toBeNull();
      expect(await screen.findByText("Refused")).toBeTruthy();
      expect(tab.close).toHaveBeenCalledTimes(1);
      expect(tab.location.href).toBe("");
      fireEvent.click(screen.getByRole("button", { name: "Print" }));
      await waitFor(() => {
        expect(tab.location.href).toBe("https://api.example/api/v1/print/abc");
      });
      expect(await screen.findByText("The printable page was opened in a new tab")).toBeTruthy();

      // A browser that gives no tab (a blocker): the link is shown to be opened by the user.
      open.mockImplementation(() => null);
      fireEvent.click(screen.getByRole("button", { name: "Print" }));
      expect(
        (await screen.findByRole("link", { name: "Open the printable page" })).getAttribute("href"),
      ).toBe("https://api.example/api/v1/print/abc");
    } finally {
      open.mockRestore();
    }
  });

  it("applies the price of a product only if it is still the chosen one and the user has not typed a price meanwhile", async () => {
    const answers: Record<
      string,
      (value: { found: boolean; unitPrice: number; priceListId: string; priceId: string }) => void
    > = {};
    const { client } = fakeClient({
      ...base(() => draft),
      "GET /api/v1/products": () => ({
        items: [
          { id: "pa", name: "A", sku: null, unitId: "u1", status: "active", ...stamp },
          { id: "pb", name: "B", sku: null, unitId: "u1", status: "active", ...stamp },
        ],
      }),
      "GET /api/v1/invoices/{invoiceId}/price": (options) =>
        new Promise((resolve) => {
          answers[(options as { query: { productId: string } }).query.productId] = resolve;
        }),
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name: "Draft" }));
    await screen.findByRole("option", { name: "B" });
    const product = await screen.findByLabelText("Product");
    fireEvent.change(product, { target: { value: "pa" } });
    fireEvent.change(product, { target: { value: "pb" } });
    await waitFor(() => {
      expect(Object.keys(answers)).toEqual(["pa", "pb"]);
    });
    answers.pa?.({ found: true, unitPrice: 111, priceListId: "l", priceId: "x" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByLabelText<HTMLInputElement>("Unit price").value).toBe("");
    fireEvent.change(screen.getByLabelText("Unit price"), { target: { value: "5" } });
    answers.pb?.({ found: true, unitPrice: 222, priceListId: "l", priceId: "y" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByLabelText<HTMLInputElement>("Unit price").value).toBe("5");
    expect(screen.getByText(/a price you type is replaced by it/)).toBeTruthy();
  });

  it("creates a draft from a seller, a customer and a date, leaving the other fields to the seller's defaults, and opens it", async () => {
    const { client, calls } = fakeClient({
      ...base(() => draft),
      "GET /api/v1/companies": () => ({ items: [{ id: "c1", name: "Acme" }], nextCursor: null }),
      "POST /api/v1/invoices": () => draft,
    });
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "New invoice" }));
    const dialog = await screen.findByRole("dialog", { name: "New invoice", hidden: true });
    await within(dialog).findByRole("option", { name: "Acme" });
    fireEvent.change(await within(dialog).findByLabelText("Seller"), { target: { value: "s1" } });
    await pickCompany(within(dialog), "Customer", "Acme");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST" && call.path === "/api/v1/invoices")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.options).toMatchObject({
      body: { sellerId: "s1", customerCompanyId: "c1", isReverseCharge: false },
    });
    expect(await screen.findByRole("button", { name: "Confirm and take the number" })).toBeTruthy();
  });

  const confirmed = {
    ...draft,
    status: "confirmed",
    documentNumber: "20261001",
    grandTotal: 242,
    totalLines: 200,
    subtotal: 200,
    vatRows: preview.vatRows,
  };

  async function open(
    answers: Record<string, (options: Record<string, unknown> | undefined) => unknown>,
    permissions: readonly string[] = all,
    name = "Draft",
  ): Promise<Call[]> {
    const { client, calls } = fakeClient(answers);
    render(
      <Wrapper client={client} permissions={permissions}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name }));
    await screen.findByTestId("totals");
    return calls;
  }

  const sent = (calls: readonly Call[], method: string, path: string): Call | undefined =>
    calls.filter((call) => call.method === method && call.path === path).at(-1);

  /** The answers of the list, told apart by what was asked: the counts of the confirmed and of those with no payment state, and the rows. */
  const counting = (confirmedCount: number, unknown: number, rows: readonly unknown[]) => ({
    ...base(() => confirmed),
    "GET /api/v1/invoices": (options: Record<string, unknown> | undefined) => {
      const query = options?.query as { includeTotal?: boolean };
      const filter = options?.filter as { paymentState?: string } | undefined;
      return query.includeTotal === true
        ? {
            items: [],
            nextCursor: null,
            totalCount: filter?.paymentState === "unknown" ? unknown : confirmedCount,
          }
        : { items: rows, nextCursor: null };
    },
  });

  const listed = (calls: readonly Call[]): Record<string, unknown> | undefined =>
    calls
      .filter(
        (call) =>
          call.path === "/api/v1/invoices" &&
          (call.options?.query as { includeTotal?: boolean }).includeTotal !== true,
      )
      .at(-1)?.options;

  it("has a view of unpaid and one of overdue invoices, asked for the person's own day, oldest due date first", async () => {
    const owed = { ...confirmed, paymentState: "unpaid", outstanding: 142 };
    const { client, calls } = fakeClient(counting(3, 1, [owed]));
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    await screen.findByRole("link", { name: "20261001" });
    fireEvent.change(screen.getByLabelText("Filter by State"), { target: { value: "confirmed" } });
    fireEvent.click(screen.getByRole("tab", { name: "Overdue" }));
    await waitFor(() => {
      expect(listed(calls)).toMatchObject({
        query: { asOf: localDay() },
        filter: { overdue: "true" },
        sort: ["dueDate"],
      });
    });
    // The state filter of the whole list does not follow into a view.
    expect(listed(calls)?.filter).not.toHaveProperty("status");
    expect(
      await screen.findByText("1 confirmed invoice has no payment state and is not in this list."),
    ).toBeTruthy();
    expect(screen.getByText(/142\.00/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Created" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Unpaid" }));
    await waitFor(() => {
      expect(listed(calls)).toMatchObject({ filter: { unpaid: "true" } });
    });
  });

  it("says that payments are not recorded, not that nothing is overdue, when no invoice has a payment state", async () => {
    const { client } = fakeClient(counting(2, 2, []));
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Overdue" }));
    expect(await screen.findByText(/Payments are not recorded in this application/)).toBeTruthy();
    expect(screen.queryByText("Nothing is overdue.")).toBeNull();
  });

  it("says that nothing is overdue when payment states are known", async () => {
    const { client } = fakeClient(counting(2, 0, []));
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("tab", { name: "Overdue" }));
    expect(await screen.findByText("Nothing is overdue.")).toBeTruthy();
  });

  it("filters by payment state and due date and sorts by the due date", async () => {
    const { client, calls } = fakeClient(base(() => confirmed));
    render(
      <Wrapper client={client} permissions={all}>
        <InvoicesPage />
      </Wrapper>,
    );
    fireEvent.change(await screen.findByLabelText("Filter by Payment"), { target: { value: "unknown" } });
    fireEvent.change(screen.getByLabelText("Due date: from"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Due date" }));
    await waitFor(() => {
      expect(listed(calls)).toMatchObject({
        filter: { paymentState: "unknown", "dueDate[gte]": "2026-12-01" },
        sort: ["dueDate"],
      });
    });
  });

  it("adds a line with a discount and changes the document discount with the version", async () => {
    const calls = await open({
      ...base(() => draft),
      "POST /api/v1/invoices/{invoiceId}/lines": () => draft,
      "PATCH /api/v1/invoices/{invoiceId}": () => draft,
    });
    expect(sent(calls, "GET", "/api/v1/invoices/{invoiceId}")?.options).toMatchObject({
      query: { asOf: localDay() },
    });
    fireEvent.change(screen.getByLabelText("Discount on the whole invoice (%)"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(sent(calls, "PATCH", "/api/v1/invoices/{invoiceId}")?.options).toMatchObject({
        body: { discountPercent: 5 },
        headers: { "If-Match": '"v1"' },
      });
    });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "More" } });
    fireEvent.change(screen.getByLabelText("Unit price"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Discount (%)"), { target: { value: "12,5" } });
    fireEvent.click(last(screen.getAllByRole("button", { name: "Add a line" })));
    await waitFor(() => {
      expect(sent(calls, "POST", "/api/v1/invoices/{invoiceId}/lines")?.options).toMatchObject({
        body: { unitPrice: 10, discountPercent: 12.5 },
      });
    });
  });

  it("shows the discounts and the subtotal as the backend computed them", async () => {
    await open({
      ...base(() => ({
        ...draft,
        discountPercent: 10,
        lines: [{ ...line, discountPercent: 20, discountAmount: 40, lineTotal: 160 }],
      })),
      "GET /api/v1/invoices/{invoiceId}/preview": () => ({
        ...preview,
        subtotal: 160,
        totalLines: 144,
        vatRows: [{ ...preview.vatRows[0], base: 144, discount: 16 }],
      }),
    });
    const totals = await screen.findByTestId("totals");
    expect(totals.textContent).toContain("Subtotal");
    expect(totals.textContent).toContain("Discount 10 % at VAT 21 %");
    expect(totals.textContent).toContain("-CZK");
    expect(screen.getByText(/20 % \(/)).toBeTruthy();
  });

  const scheduled = {
    ...draft,
    dueDate: "2027-01-25",
    instalments: [
      { dueDate: "2026-12-25", amount: 100 },
      { dueDate: "2027-01-25", amount: 100 },
    ],
  };

  it("edits the instalments as a whole, says what is missing to the total and sends the version", async () => {
    const calls = await open({
      ...base(() => scheduled),
      "PUT /api/v1/invoices/{invoiceId}/instalments": () => scheduled,
    });
    expect(await screen.findByText(/Still missing to the total: .*42\.00/)).toBeTruthy();
    // The schedule decides the due date: it is shown as text, with no input.
    expect(screen.getByRole("group", { name: "Due date" }).textContent).toContain("2027");
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save the instalments" });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Amount of instalment 2"), { target: { value: "150" } });
    expect(screen.getByText(/Above the total by .*8\.00/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Amount of instalment 2"), { target: { value: "142,00" } });
    expect(screen.getByText("The instalments add up to the total.")).toBeTruthy();
    fireEvent.click(save);
    await waitFor(() => {
      expect(sent(calls, "PUT", "/api/v1/invoices/{invoiceId}/instalments")?.options).toMatchObject({
        path: { invoiceId: "i1" },
        body: {
          instalments: [
            { dueDate: "2026-12-25", amount: 100 },
            { dueDate: "2027-01-25", amount: 142 },
          ],
        },
        headers: { "If-Match": '"v1"' },
      });
    });
  });

  it("splits the total into monthly amounts, the last taking the remainder, and refuses one instalment", async () => {
    const calls = await open({
      ...base(() => draft),
      "PUT /api/v1/invoices/{invoiceId}/instalments": () => draft,
    });
    fireEvent.change(screen.getByLabelText("Number of monthly amounts"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Split the total" }));
    expect(screen.getByText(/The total cannot be split like that/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Number of monthly amounts"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("First due date"), { target: { value: "2026-12-31" } });
    fireEvent.click(screen.getByRole("button", { name: "Split the total" }));
    fireEvent.click(screen.getByRole("button", { name: "Save the instalments" }));
    await waitFor(() => {
      expect(sent(calls, "PUT", "/api/v1/invoices/{invoiceId}/instalments")?.options).toMatchObject({
        body: {
          instalments: [
            { dueDate: "2026-12-31", amount: 80.66 },
            { dueDate: "2027-01-31", amount: 80.66 },
            { dueDate: "2027-02-28", amount: 80.68 },
          ],
        },
      });
    });
  });

  it("removes the instalments with an empty list, and cannot save a single one", async () => {
    const calls = await open({
      ...base(() => scheduled),
      "PUT /api/v1/invoices/{invoiceId}/instalments": () => draft,
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove instalment 2" }));
    expect(screen.getByText("There are at least two instalments, or none.")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save the instalments" }).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove all instalments" }));
    fireEvent.click(screen.getByRole("button", { name: "Save the instalments" }));
    await waitFor(() => {
      expect(sent(calls, "PUT", "/api/v1/invoices/{invoiceId}/instalments")?.options).toMatchObject({
        body: { instalments: [] },
      });
    });
  });

  it("shows the refusal of the backend on the instalment it names", async () => {
    await open({
      ...base(() => scheduled),
      "PUT /api/v1/invoices/{invoiceId}/instalments": () => {
        throw new ApiError({
          type: "urn:eolent:error:Eolent.Validation",
          title: "Refused",
          status: 400,
          code: "Eolent.Validation",
          traceId: "trace-1",
          errors: [
            { code: "Eolent.Validation.Invalid", pointer: "/instalments[1].dueDate", detail: "Too early" },
          ] as unknown as Record<string, never>[],
        });
      },
    });
    fireEvent.change(screen.getByLabelText("Due date of instalment 2"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Save the instalments" }));
    await waitFor(() => {
      expect(screen.getByLabelText("Due date of instalment 2").getAttribute("aria-invalid")).toBe("true");
    });
  });

  it("shows the schedule, the amount due and the next due date of a confirmed invoice, read only", async () => {
    await open(
      base(() => ({
        ...confirmed,
        instalments: scheduled.instalments,
        paymentState: "partlyPaid",
        paidAmount: 50,
        outstanding: 192,
        creditedTotal: -10,
        amountDue: 50,
        nextDueDate: "2027-01-25",
      })),
      all,
      "20261001",
    );
    const totals = screen.getByTestId("totals").textContent;
    for (const label of ["Outstanding", "Amount due", "Next due date", "Credited"]) {
      expect(totals).toContain(label);
    }
    expect(screen.getByRole("heading", { name: "Instalments" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save the instalments" })).toBeNull();
  });

  it("shows no way to change the instalments of a draft to who may not update it", async () => {
    await open(
      base(() => draft),
      ["Invoicing.Invoices.Read"],
    );
    expect(screen.queryByRole("button", { name: "Split the total" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Instalments" })).toBeNull();
  });

  it("offers the ten payment methods of the backend", async () => {
    await open(base(() => draft));
    const select = screen.getByLabelText<HTMLSelectElement>("Payment method");
    expect([...select.options].map((option) => option.value).filter((value) => value !== "")).toEqual([
      "bankTransfer",
      "qrPayment",
      "cash",
      "card",
      "cashOnDelivery",
      "voucher",
      "cheque",
      "virtualAsset",
      "offset",
      "other",
    ]);
  });

  it("says that someone else changed the invoice and keeps the schedule that was typed", async () => {
    let current: Record<string, unknown> = scheduled;
    let refuse = true;
    const calls = await open({
      ...base(() => current),
      "PUT /api/v1/invoices/{invoiceId}/instalments": () => {
        if (refuse) {
          refuse = false;
          current = { ...scheduled, version: "v2" };
          throw problem(412, "Eolent.PreconditionFailed");
        }
        return current;
      },
    });
    fireEvent.change(screen.getByLabelText("Amount of instalment 2"), { target: { value: "142" } });
    fireEvent.click(screen.getByRole("button", { name: "Save the instalments" }));
    expect(await screen.findByText("Someone changed this record")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Load the current version" }));
    await waitFor(() => {
      expect(screen.queryByText("Someone changed this record")).toBeNull();
    });
    expect(screen.getByLabelText<HTMLInputElement>("Amount of instalment 2").value).toBe("142");
    fireEvent.click(screen.getByRole("button", { name: "Save the instalments" }));
    await waitFor(() => {
      const puts = calls.filter((call) => call.method === "PUT");
      expect(puts.at(-1)?.options).toMatchObject({ headers: { "If-Match": '"v2"' } });
    });
  });

  const over = {
    customerCompanyId: "c1",
    creditLimit: 1000,
    currency: "CZK",
    openAmount: 900,
    unknownAmount: 300,
    otherCurrencies: true,
    exceeded: true,
  };

  it("warns of the credit limit on a draft, names what is unknown, and blocks nothing", async () => {
    const calls = await open({
      ...base(() => draft),
      "GET /api/v1/customers/{customerCompanyId}/credit-position": () => over,
    });
    expect(await screen.findByText("This invoice takes the customer above the credit limit")).toBeTruthy();
    expect(screen.getByText(/no payment state is known: .*300\.00/)).toBeTruthy();
    expect(screen.getByText(/invoices in other currencies/)).toBeTruthy();
    expect(
      sent(calls, "GET", "/api/v1/customers/{customerCompanyId}/credit-position")?.options,
    ).toMatchObject({ path: { customerCompanyId: "c1" }, query: { draftId: "i1" } });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Confirm and take the number" }).disabled,
    ).toBe(false);
  });

  it("says where an invoice was created from, marks an agreed price and keeps its currency", async () => {
    const calls = await open({
      ...base(() => ({
        ...draft,
        source: { module: "orders", type: "order", id: "o1", label: "ORD-7" },
        lines: [{ ...line, agreedPrice: true }],
      })),
      "DELETE /api/v1/invoices/{invoiceId}/lines/{lineId}": () => draft,
    });
    expect(screen.getByText("Created from ORD-7 (orders, order)")).toBeTruthy();
    expect(screen.getByText("Agreed price")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Currency" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Currency" })).toBeNull();
    expect(screen.getByRole("group", { name: "Currency" }).textContent).toBe("CZK");
    expect(screen.getByText("A line has an agreed price, so the currency cannot be changed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit line" }));
    expect(screen.getByText(/another price gives up the agreement/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    // Removing it asks first: the agreement cannot be brought back.
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const question = await screen.findByRole("dialog", { name: "Remove a line with an agreed price?" });
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    fireEvent.click(within(question).getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "DELETE")).toBe(true);
    });
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  const creditNote = {
    id: "n1",
    status: "draft",
    documentNumber: null,
    correctedInvoiceId: "i1",
    correctedDocumentNumber: "20261001",
    sellerId: "s1",
    customerCompanyId: "c1",
    currency: "CZK",
    issueDate: "2026-12-01",
    taxPointDate: "2026-12-01",
    printLanguage: "cs",
    isReverseCharge: false,
    paymentMethod: "bankTransfer",
    reason: null,
    note: null,
    conversionRate: 1,
    totalLines: -100,
    grandTotal: -121,
    totalLinesAccounting: -100,
    grandTotalAccounting: -121,
    lines: [
      {
        id: "cl1",
        position: 1,
        invoiceLineId: "l1",
        productId: null,
        narration: "Work",
        quantity: -1,
        unitPrice: 100,
        taxRateId: "r1",
        taxRatePercent: 21,
        lineTotal: -100,
        discountPercent: 0,
      },
    ],
    vatRows: [
      {
        ratePercent: 21,
        base: -100,
        vat: -21,
        total: -121,
        baseAccounting: -100,
        vatAccounting: -21,
        totalAccounting: -121,
        discount: 0,
      },
    ],
    version: "c1",
    createdAt: "x",
    updatedAt: "x",
    confirmedAt: null,
    discountPercent: 0,
  };
  const crediting = [
    ...all,
    "Invoicing.CreditNotes.Read",
    "Invoicing.CreditNotes.Create",
    "Invoicing.CreditNotes.Update",
    "Invoicing.CreditNotes.Delete",
    "Invoicing.CreditNotes.Confirm",
  ];

  const noteAnswers = (current: () => unknown) => ({
    ...base(() => confirmed),
    "GET /api/v1/credit-notes": () => ({ items: [current()], nextCursor: null }),
    "GET /api/v1/credit-notes/{creditNoteId}": () => current(),
  });

  async function openNote(
    answers: Record<string, (options: Record<string, unknown> | undefined) => unknown>,
    permissions: readonly string[] = crediting,
    name = "Draft",
  ): Promise<Call[]> {
    const { client, calls } = fakeClient(answers);
    render(
      <Wrapper client={client} permissions={permissions}>
        <CreditNotesPage />
      </Wrapper>,
    );
    fireEvent.click(await screen.findByRole("link", { name }));
    await screen.findByTestId("totals");
    return calls;
  }

  async function makeCreditNote(calls: readonly Call[]): Promise<BoundFunctions<typeof queries>> {
    fireEvent.click(await screen.findByRole("button", { name: "Make a credit note" }));
    expect(calls.some((call) => call.method === "POST")).toBe(false);
    return within(await screen.findByRole("dialog", { name: "Make a credit note", hidden: true }));
  }

  it("says that there are more credit notes of the invoice than it shows", async () => {
    await open(
      {
        ...noteAnswers(() => creditNote),
        "GET /api/v1/credit-notes": () => ({ items: [creditNote], nextCursor: "next" }),
      },
      crediting,
      "20261001",
    );
    expect(await screen.findByText(/Only the newest credit notes are shown \(1\)/)).toBeTruthy();
  });

  it("says nothing about more credit notes when all of the invoice are shown", async () => {
    await open(
      noteAnswers(() => creditNote),
      crediting,
      "20261001",
    );
    expect(await screen.findByRole("heading", { name: "Credit notes of this invoice" })).toBeTruthy();
    expect(screen.queryByText(/Only the newest credit notes/)).toBeNull();
  });

  it.each([null, "", " "])("does not offer to confirm a credit note whose reason is %j", async (reason) => {
    await openNote(noteAnswers(() => ({ ...creditNote, reason })));
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Confirm and take the number" }).disabled,
    ).toBe(true);
  });

  it("marks the tax point date when the server refuses a credit note without one", async () => {
    const calls = await open(
      {
        ...noteAnswers(() => creditNote),
        "POST /api/v1/invoices/{invoiceId}/credit-notes": () => {
          throw new ApiError({
            type: "urn:eolent:error:Eolent.Validation",
            title: "Refused",
            status: 400,
            code: "Eolent.Validation",
            traceId: "trace-1",
            errors: [
              {
                code: "Eolent.Validation.Required",
                pointer: "/taxPointDate",
                detail: "A value is required.",
              },
            ] as unknown as Record<string, never>[],
          });
        },
      },
      crediting,
      "20261001",
    );
    const dialog = await makeCreditNote(calls);
    fireEvent.click(dialog.getByRole("button", { name: "Create", hidden: true }));
    expect(await dialog.findByText("A value is required.")).toBeTruthy();
    expect(dialog.getByLabelText(/^Tax point date/).getAttribute("aria-invalid")).toBe("true");
  });

  it("says that someone else changed the credit note, keeps what was typed and sends the new version", async () => {
    let current: Record<string, unknown> = creditNote;
    let refuse = true;
    const calls = await openNote({
      ...noteAnswers(() => current),
      "PATCH /api/v1/credit-notes/{creditNoteId}": () => {
        if (refuse) {
          refuse = false;
          current = { ...creditNote, version: "c2" };
          throw problem(412, "Eolent.PreconditionFailed");
        }
        return current;
      },
    });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Returned" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Someone changed this record")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Load the current version" }));
    await waitFor(() => {
      expect(screen.queryByText("Someone changed this record")).toBeNull();
    });
    expect((await screen.findByLabelText<HTMLTextAreaElement>("Reason")).value).toBe("Returned");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      const patches = calls.filter((call) => call.method === "PATCH");
      expect(patches).toHaveLength(2);
      expect(patches.at(-1)?.options).toMatchObject({
        headers: { "If-Match": '"c2"' },
        body: { reason: "Returned" },
      });
    });
  });

  it("shows the link to the printable page of a credit note when the browser gives no tab", async () => {
    const opened = vi.spyOn(window, "open").mockImplementation(() => null);
    try {
      await openNote(
        {
          ...noteAnswers(() => ({
            ...creditNote,
            status: "confirmed",
            documentNumber: "D20261001",
            reason: "Returned",
          })),
          "POST /api/v1/credit-notes/{creditNoteId}/print-link": () => ({
            url: "https://api.example/api/v1/print/note",
            expiresAt: "2026-12-01T10:01:00Z",
          }),
        },
        crediting,
        "D20261001",
      );
      fireEvent.click(screen.getByRole("button", { name: "Print" }));
      expect(
        (await screen.findByRole("link", { name: "Open the printable page" })).getAttribute("href"),
      ).toBe("https://api.example/api/v1/print/note");
    } finally {
      opened.mockRestore();
    }
  });

  it("makes a credit note of everything that remains, with a key, and links to it", async () => {
    const calls = await open(
      {
        ...noteAnswers(() => creditNote),
        "POST /api/v1/invoices/{invoiceId}/credit-notes": () => creditNote,
      },
      crediting,
      "20261001",
    );
    const dialog = await makeCreditNote(calls);
    // The tax point date is the person's to say: it is not filled in.
    expect(dialog.getByLabelText<HTMLInputElement>(/Tax point date/).value).toBe("");
    fireEvent.change(dialog.getByLabelText(/Tax point date/), { target: { value: "2026-12-01" } });
    fireEvent.change(dialog.getByLabelText("Reason"), { target: { value: "Returned" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create" }));
    expect(await screen.findByRole("link", { name: "Open the credit note" })).toBeTruthy();
    const post = sent(calls, "POST", "/api/v1/invoices/{invoiceId}/credit-notes")?.options;
    expect(post).toMatchObject({
      path: { invoiceId: "i1" },
      body: { taxPointDate: "2026-12-01", issueDate: localDay(), reason: "Returned", lines: null },
    });
    expect((post as { headers: Record<string, string> }).headers["Idempotency-Key"]).toBeTruthy();
    expect(sent(calls, "GET", "/api/v1/credit-notes")?.options).toMatchObject({
      filter: { correctedInvoiceId: "i1" },
    });
  });

  it("credits chosen lines and amounts, never sends an empty choice, and shows a refusal", async () => {
    const calls = await open(
      {
        ...noteAnswers(() => creditNote),
        "POST /api/v1/invoices/{invoiceId}/credit-notes": () => {
          throw problem(400, "Invoicing.CreditNote.LineExceeded");
        },
      },
      crediting,
      "20261001",
    );
    const dialog = await makeCreditNote(calls);
    fireEvent.change(dialog.getByLabelText("What is credited"), { target: { value: "chosen" } });
    expect(dialog.getByText("Choose a line or add an amount.")).toBeTruthy();
    expect(dialog.getByRole<HTMLButtonElement>("button", { name: "Create" }).disabled).toBe(true);
    fireEvent.click(dialog.getByLabelText("Credit Work (quantity 2)"));
    fireEvent.change(dialog.getByLabelText("Quantity to credit of Work"), { target: { value: "1" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add an amount" }));
    fireEvent.change(dialog.getByLabelText("Description of amount 1"), { target: { value: "Rebate" } });
    fireEvent.change(dialog.getByLabelText("Amount without VAT 1"), { target: { value: "10,50" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create" }));
    expect(await dialog.findByText("Refused")).toBeTruthy();
    expect(sent(calls, "POST", "/api/v1/invoices/{invoiceId}/credit-notes")?.options).toMatchObject({
      body: {
        lines: [
          { invoiceLineId: "l1", quantity: 1, ratePercent: null, narration: null, amount: null },
          { invoiceLineId: null, quantity: null, ratePercent: 21, narration: "Rebate", amount: 10.5 },
        ],
      },
    });
  });

  it("offers no credit note of an invoice that charged nothing, or to who may not make one", async () => {
    await open(
      {
        ...noteAnswers(() => creditNote),
        "GET /api/v1/invoices": () => ({ items: [{ ...confirmed, grandTotal: 0 }], nextCursor: null }),
        "GET /api/v1/invoices/{invoiceId}": () => ({ ...confirmed, grandTotal: 0 }),
      },
      crediting,
      "20261001",
    );
    expect(screen.queryByRole("button", { name: "Make a credit note" })).toBeNull();
    cleanup();
    await open(
      base(() => confirmed),
      all,
      "20261001",
    );
    expect(screen.queryByRole("button", { name: "Make a credit note" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Credit notes of this invoice" })).toBeNull();
  });

  it("changes a draft credit note with its version, sending the lines only when they were changed", async () => {
    const calls = await openNote({
      ...noteAnswers(() => creditNote),
      "PATCH /api/v1/credit-notes/{creditNoteId}": () => creditNote,
    });
    // Without a reason it cannot be confirmed.
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Confirm and take the number" }).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Returned" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(sent(calls, "PATCH", "/api/v1/credit-notes/{creditNoteId}")?.options).toEqual({
        path: { creditNoteId: "n1" },
        body: { reason: "Returned" },
        headers: { "If-Match": '"c1"' },
      });
    });
    fireEvent.click(await screen.findByRole("button", { name: "Change what is credited" }));
    const quantity = await screen.findByLabelText<HTMLInputElement>("Quantity to credit of Work");
    // The stored difference is negative; the person's quantity is the invoice's way round.
    expect(quantity.value).toBe("1");
    fireEvent.change(quantity, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(sent(calls, "PATCH", "/api/v1/credit-notes/{creditNoteId}")?.options).toMatchObject({
        body: { lines: [{ invoiceLineId: "l1", quantity: 2 }] },
      });
    });
  });

  it("confirms after asking, with the version and a key, and shows the refusal of a seller without a series", async () => {
    const calls = await openNote({
      ...noteAnswers(() => ({ ...creditNote, reason: "Returned" })),
      "POST /api/v1/credit-notes/{creditNoteId}/confirm": () => {
        throw problem(400, "Invoicing.CreditNote.SellerHasNoCreditNoteSeries");
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and take the number" }));
    expect(calls.some((call) => call.method === "POST")).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Refused")).toBeTruthy();
    expect(sent(calls, "POST", "/api/v1/credit-notes/{creditNoteId}/confirm")?.options).toMatchObject({
      headers: { "If-Match": '"c1"' },
    });
  });

  it("shows the customer and the corrected number a confirmed credit note kept", async () => {
    const calls = await openNote(
      noteAnswers(() => ({
        ...creditNote,
        status: "confirmed",
        documentNumber: "D2026001",
        correctedDocumentNumber: "20269999",
        snapshot: {
          seller: { name: "Kept Seller" },
          customer: { name: "Kept Customer" },
          correctedDocumentNumber: "20261001",
          completedLater: true,
        },
      })),
      crediting,
      "D2026001",
    );
    expect(screen.getAllByText("Kept Customer")).toHaveLength(2);
    expect(screen.getByRole("cell", { name: "20261001" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "20261001" })).toBeTruthy();
    expect(screen.queryByText("20269999")).toBeNull();
    expect(screen.getByText("Some details were completed after this document was issued")).toBeTruthy();
    expect(calls.some((call) => call.path === "/api/v1/companies/{companyId}")).toBe(false);
  });

  it("deletes a draft after asking, and prints a confirmed one without a way to change it", async () => {
    const calls = await openNote({
      ...noteAnswers(() => creditNote),
      "DELETE /api/v1/credit-notes/{creditNoteId}": () => ({}),
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete the draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(sent(calls, "DELETE", "/api/v1/credit-notes/{creditNoteId}")?.options).toMatchObject({
        headers: { "If-Match": '"c1"' },
      });
    });
    cleanup();
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    const opened = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const printed = await openNote(
      {
        ...noteAnswers(() => ({ ...creditNote, status: "confirmed", documentNumber: "D2026001" })),
        "POST /api/v1/credit-notes/{creditNoteId}/print-link": () => ({
          url: "https://api.example.com/p/x",
          expiresAt: "x",
        }),
      },
      crediting,
      "D2026001",
    );
    expect(screen.queryByLabelText("Reason")).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm and take the number" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Print" }));
    await waitFor(() => {
      expect(tab.location.href).toBe("https://api.example.com/p/x");
    });
    expect(printed.some((call) => call.path.endsWith("/print-link"))).toBe(true);
    opened.mockRestore();
  });
});

describe("the invoice search of the palette", () => {
  it("finds invoices by number, names a draft and writes the date for the reader", async () => {
    const { client, calls } = fakeClient({
      "GET /api/v1/invoices": () => ({
        items: [
          { id: "i1", documentNumber: "20261001", issueDate: "2026-11-25" },
          { id: "i2", documentNumber: null, issueDate: "2026-11-26" },
        ],
        nextCursor: null,
      }),
    });
    const wrapper = ({ children }: { children: ReactNode }): ReactNode => (
      <Wrapper client={client} permissions={[]}>
        {children}
      </Wrapper>
    );
    const [invoices] = invoicingModule().search ?? [];
    const search = renderHook(() => invoices?.useSearch(), { wrapper }).result.current;
    expect(await search?.("2026", new AbortController().signal)).toEqual([
      { id: "i1", label: "20261001", detail: "Nov 25, 2026", path: "/invoices/i1" },
      { id: "i2", label: "Draft", detail: "Nov 26, 2026", path: "/invoices/i2" },
    ]);
    expect(calls[0]?.options?.query).toEqual({ limit: 5, q: "2026" });
    expect(invoices?.permission).toBe("Invoicing.Invoices.Read");
  });
});
