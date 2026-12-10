import { describe, expect, it } from "bun:test";

import { KIOSK_PRINT_BRIDGE_STORE_ID, tillBridgeStoreUrl } from "@/lib/till-print-bridge-download";

describe("tillBridgeStoreUrl", () => {
  it("links this Windows PC to the live Store page", () => {
    expect(KIOSK_PRINT_BRIDGE_STORE_ID).toBe("9NZBBZP8X77N");
    expect(tillBridgeStoreUrl("windows")).toBe(
      "https://apps.microsoft.com/detail/9NZBBZP8X77N?hl=en-US&gl=KE",
    );
  });

  it("links Windows 10/11 to the Store page", () => {
    expect(tillBridgeStoreUrl("windows", "9ABCDEFGHJKL")).toBe(
      "https://apps.microsoft.com/detail/9ABCDEFGHJKL?hl=en-US&gl=KE",
    );
  });

  it("never offers the Store on Windows 7, macOS or Linux", () => {
    for (const os of ["windows7", "macos", "linux"] as const) {
      expect(tillBridgeStoreUrl(os, "9ABCDEFGHJKL")).toBeNull();
    }
  });

  it("ignores an ID that is not a Store product ID", () => {
    expect(tillBridgeStoreUrl("windows", "9ABC/../evil")).toBeNull();
    expect(tillBridgeStoreUrl("windows", "  ")).toBeNull();
  });
});
