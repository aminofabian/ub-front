export type TabPaymentStatementLine = {
  at: string;
  kind: string;
  credit: number | string;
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
  let latestIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]?.kind === "credit_payment") latestIndex = i;
  }
  if (latestIndex < 0) return null;
  const reversed = lines
    .slice(latestIndex + 1)
    .some((line) => line.kind === "credit_payment_reversal");
  if (reversed) return null;
  const line = lines[latestIndex]!;
  const amount = toAmount(line.credit);
  if (amount <= 0) return null;
  return { at: line.at, amount };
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
