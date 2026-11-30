import { describe, expect, test } from "bun:test";

import { ordersNeedingAttention } from "./web-order-attention";

const o = (id: string, status: string, fulfillmentStatus?: string | null) => ({
  id,
  status,
  fulfillmentStatus,
});

describe("ordersNeedingAttention", () => {
  test("a new order nobody has confirmed or seen calls for attention", () => {
    expect(
      ordersNeedingAttention(
        [o("a", "paid", "awaiting_confirmation"), o("b", "pending_payment", null)],
        new Set(),
      ),
    ).toEqual(["a", "b"]);
  });

  test("seen on this till, or confirmed anywhere, is quiet", () => {
    expect(
      ordersNeedingAttention(
        [
          o("seen", "paid", "awaiting_confirmation"),
          o("packing", "paid", "confirmed"),
          o("ready", "paid", "dispatched"),
        ],
        new Set(["seen"]),
      ),
    ).toEqual([]);
  });

  test("cancelled and failed orders never call", () => {
    expect(
      ordersNeedingAttention(
        [o("x", "cancelled", "awaiting_confirmation"), o("y", "payment_failed", null)],
        new Set(),
      ),
    ).toEqual([]);
  });
});
