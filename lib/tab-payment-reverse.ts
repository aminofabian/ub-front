export type TabPaymentStatementLine = {
  at: string;
  kind: string;
  credit: number | string;
  /** Set by the statement: a payment_reversal points at this payment. */
  reversed?: boolean | null;
};

export type LatestReversibleTabPayment = {
  at: string;
  amount: number;
};

function toAmount(value: number | string): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * The most recent tab payment that can still be undone. Statement lines must
 * be in chronological order, matching the credit-statement API.
 */
export function latestReversibleTabPayment(
  lines: TabPaymentStatementLine[],
): LatestReversibleTabPayment | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line?.kind !== "credit_payment") continue;
    if (line.reversed === true) continue;
    // Older payloads did not carry the flag: treat any later reversal as unknown.
    if (
      line.reversed !== false &&
      lines
        .slice(i + 1)
        .some((later) => later.kind === "credit_payment_reversal")
    ) {
      continue;
    }
    const amount = toAmount(line.credit);
    if (amount <= 0) return null;
    return { at: line.at, amount };
  }
  return null;
}

export function paymentSlipMatchesLatest(
  slip: { amount: number; paidAt?: string },
  latest: LatestReversibleTabPayment,
): boolean {
  if (Math.abs(slip.amount - latest.amount) > 0.001) return false;
  if (!slip.paidAt) return false;
  if (slip.paidAt === latest.at) return true;
  const slipAt = Date.parse(slip.paidAt);
  const latestAt = Date.parse(latest.at);
  return (
    Number.isFinite(slipAt) &&
    Number.isFinite(latestAt) &&
    Math.abs(slipAt - latestAt) < 1000
  );
}
