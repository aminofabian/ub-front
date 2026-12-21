import { describe, expect, it } from "vitest";

import {
  latestReversibleTabPayment,
  paymentSlipMatchesLatest,
} from "@/lib/tab-payment-reverse";

describe("latestReversibleTabPayment", () => {
  it("returns the newest payment when it has not been reversed", () => {
    expect(
      latestReversibleTabPayment([
        { at: "2026-12-21T10:00:00Z", kind: "credit_debt", credit: 0 },
        { at: "2026-12-21T11:00:00Z", kind: "credit_payment", credit: 3000 },
        { at: "2026-12-21T12:00:00Z", kind: "credit_payment", credit: "90934.00" },
      ]),
    ).toEqual({ at: "2026-12-21T12:00:00Z", amount: 90934 });
  });

  it("hides reverse after that payment is undone", () => {
    expect(
      latestReversibleTabPayment([
        { at: "2026-12-21T12:00:00Z", kind: "credit_payment", credit: 90934 },
        {
          at: "2026-12-21T12:05:00Z",
          kind: "credit_payment_reversal",
          credit: 90934,
        },
      ]),
    ).toBeNull();
  });

  it("allows reverse of a later payment after an earlier reverse", () => {
    expect(
      latestReversibleTabPayment([
        { at: "2026-12-21T11:00:00Z", kind: "credit_payment", credit: 3000 },
        {
          at: "2026-12-21T11:05:00Z",
          kind: "credit_payment_reversal",
          credit: 3000,
        },
        { at: "2026-12-21T12:00:00Z", kind: "credit_payment", credit: 3000 },
      ]),
    ).toEqual({ at: "2026-12-21T12:00:00Z", amount: 3000 });
  });

  it("still finds the latest payment when an older payment was reversed", () => {
    expect(
      latestReversibleTabPayment([
        { at: "2026-12-21T11:00:00Z", kind: "credit_payment", credit: 150, reversed: true },
        { at: "2026-12-21T12:00:00Z", kind: "credit_payment", credit: 200, reversed: false },
        { at: "2026-12-21T12:05:00Z", kind: "credit_payment_reversal", credit: 150 },
      ]),
    ).toEqual({ at: "2026-12-21T12:00:00Z", amount: 200 });
  });

  it("uses the statement's reversed flag when there is no later reversal line", () => {
    expect(
      latestReversibleTabPayment([
        { at: "2026-12-21T11:00:00Z", kind: "credit_payment", credit: 150, reversed: true },
      ]),
    ).toBeNull();
  });
});

describe("paymentSlipMatchesLatest", () => {
  const latest = { at: "2026-12-21T12:00:00.000Z", amount: 90934 };

  it("matches the same amount and timestamp", () => {
    expect(
      paymentSlipMatchesLatest(
        { amount: 90934, paidAt: "2026-12-21T12:00:00.000Z" },
        latest,
      ),
    ).toBe(true);
  });

  it("rejects an older collection with a different amount", () => {
    expect(
      paymentSlipMatchesLatest(
        { amount: 3000, paidAt: "2026-12-21T11:00:00.000Z" },
        latest,
      ),
    ).toBe(false);
  });
});
