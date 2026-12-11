import { describe, expect, it } from "bun:test";

import {
  slipQrText,
  slipShowsLogo,
  type PosReceiptSnapshot,
} from "@/lib/pos-receipt";

function slip(overrides: Partial<PosReceiptSnapshot> = {}): PosReceiptSnapshot {
  return {
    businessName: "Butcher Shop",
    branchName: "Main",
    saleId: "sale-123",
    receiptNo: 42,
    soldAt: "2026-12-08T05:26:51Z",
    currency: "KES",
    status: "completed",
    lines: [],
    payments: [],
    grandTotal: 0,
    voided: false,
    template: "slip",
    ...overrides,
  };
}

describe("slip header mark", () => {
  it("uses the storefront logo instead of the receipt-number QR", () => {
    const receipt = slip({ logoUrl: "https://cdn.example/logo.png" });
    expect(slipShowsLogo(receipt)).toBe(true);
    expect(slipQrText(receipt)).toBeNull();
  });

  it("keeps a typed QR code even when a logo is set", () => {
    const receipt = slip({
      logoUrl: "https://cdn.example/logo.png",
      headerQr: "https://shop.example/pay",
    });
    expect(slipShowsLogo(receipt)).toBe(false);
    expect(slipQrText(receipt)).toBe("https://shop.example/pay");
  });

  it("falls back to the receipt number when there is no logo", () => {
    const receipt = slip({ receiptPrefix: "26-" });
    expect(slipShowsLogo(receipt)).toBe(false);
    expect(slipQrText(receipt)).toBe("Receipt 26-000042");
  });

  it("leaves the standard template alone", () => {
    const receipt = slip({
      template: "standard",
      logoUrl: "https://cdn.example/logo.png",
    });
    expect(slipShowsLogo(receipt)).toBe(false);
    expect(slipQrText(receipt)).toBeNull();
  });
});
