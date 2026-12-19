import { describe, expect, it } from "bun:test";

import { ApiRequestError } from "@/lib/api";
import {
  isMissingCatalogItemError,
  missingReceiveItemMessage,
  removedMissingReceiveItemsMessage,
} from "@/lib/receive-till-item";

describe("receive-till-item", () => {
  it("detects catalog item-not-found API errors", () => {
    const error = new ApiRequestError("Item not found", 400, {
      title: "Bad Request",
      status: 400,
      detail: "Item not found",
    });
    expect(isMissingCatalogItemError(error)).toBe(true);
    expect(isMissingCatalogItemError(new Error("Item not found"))).toBe(true);
    expect(isMissingCatalogItemError(new Error("Branch not found"))).toBe(false);
  });

  it("names the missing product in cashier copy", () => {
    expect(missingReceiveItemMessage("Apple Pink")).toBe(
      "Apple Pink is no longer in the catalog. Remove it from the manifest and try again.",
    );
    expect(removedMissingReceiveItemsMessage(["Beetroot"])).toBe(
      "Beetroot is no longer in the catalog and was removed from the manifest.",
    );
    expect(removedMissingReceiveItemsMessage(["Beetroot", "Cabbage"])).toBe(
      "2 products are no longer in the catalog and were removed from the manifest.",
    );
  });
});
