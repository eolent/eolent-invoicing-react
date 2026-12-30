// Exact arithmetic on amounts typed or received as text: whole numbers of the currency's smallest unit (bigint), so that no money goes through a binary float. It is used only where a screen has to say
// something about amounts that the backend does not compute for it: what is missing to the total in a schedule of instalments, and a split of the total into equal parts.

/** How many decimals an amount of this currency has on the screens: the currency's own, at most the two the backend accepts. */
export function currencyDigits(currency: string): number {
  try {
    return Math.min(
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ??
        2,
      2,
    );
  } catch {
    return 2;
  }
}

/** An amount (`"1250.5"`, `"99,90"`) in hundredths, or undefined when it is not an amount with at most two decimals. */
export function toCents(amount: string | number): bigint | undefined {
  const match = /^(-?)(\d+)(?:[.,](\d{0,2}))?$/.exec(String(amount).trim());
  if (match === null) {
    return undefined;
  }
  const cents = BigInt(match[2] ?? "0") * 100n + BigInt((match[3] ?? "").padEnd(2, "0"));
  return match[1] === "-" ? -cents : cents;
}

/** Hundredths as the text of an amount with a decimal point: `12345n` is `"123.45"`, `12300n` is `"123"`. */
export function fromCents(cents: bigint): string {
  const sign = cents < 0n ? "-" : "";
  const absolute = cents < 0n ? -cents : cents;
  const fraction = String(absolute % 100n).padStart(2, "0");
  return `${sign}${String(absolute / 100n)}${fraction === "00" ? "" : `.${fraction}`}`;
}

/**
 * The total split into `parts` amounts in the currency's smallest unit: equal ones, the last taking the remainder (PRD IP1). Undefined when there is nothing to split, or less than one unit per part.
 */
export function splitAmount(
  totalCents: bigint,
  parts: number,
  digits: number,
): readonly bigint[] | undefined {
  const unit = 10n ** BigInt(2 - digits);
  const count = BigInt(parts);
  const share = (totalCents / count / unit) * unit;
  if (share <= 0n) {
    return undefined;
  }
  return Array.from({ length: parts }, (_, index) =>
    index === parts - 1 ? totalCents - share * (count - 1n) : share,
  );
}
