import { describe, expect, it } from "bun:test";

import {
  branchReceiptPayload,
  branchReceiptDraft,
  clerkCounterPolicy,
  parseBranchReceipt,
} from "./branch-receipt";

describe("clerk counter policy", () => {
  it("lets every account sell or forward, and does not print, until an owner sets it", () => {
    const policy = clerkCounterPolicy(parseBranchReceipt({ phone: "0712" }));
    expect(policy).toEqual({
      sellEnabled: true,
      forwardEnabled: true,
      printReceipt: false,
      printUserId: null,
    });
  });

  it("keeps a saved choice for every account", () => {
    const settings = parseBranchReceipt({
      clerkSellEnabled: false,
      clerkForwardEnabled: true,
      clerkPrintReceipt: true,
      clerkPrintUserId: "till-1",
    });
    expect(clerkCounterPolicy(settings)).toEqual({
      sellEnabled: false,
      forwardEnabled: true,
      printReceipt: true,
      printUserId: "till-1",
    });
    const roundTrip = branchReceiptPayload(branchReceiptDraft(settings));
    expect(roundTrip.clerkSellEnabled).toBe(false);
    expect(roundTrip.clerkPrintReceipt).toBe(true);
    expect(roundTrip.clerkPrintUserId).toBe("till-1");
  });
});
